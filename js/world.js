/* ============================================================
   SIN SEÑALES — world.js
   MAPA CONSTRUIDO A MANO según las 8 fotografías de referencia.
   A  Túnel de azulejos cian            (OIP-2)
   B  Restaurante de damero rosa        (OIP-4)
   C  Galería del centro comercial      (OIP-5)  · globo de nieve
   D  Pasillo rosa con pared acanalada  (OIP-8)
   E  Sala de la máquina expendedora    (OIP-3 derecha)
   F  Piscina con tobogán y seta        (OIP-3 izquierda)
   G  Patio de ventanas                 (OIP-7)
   H  Pasillo brutalista                (OIP-6)
   I  Callejón de Hong Kong             (OIP.jpg)

   Además: la ENTIDAD que sale de una pared y desaparece.
   ============================================================ */
(function(){
'use strict';

/* ---------------------------------------------------------- */
/*  MAPA                                                       */
/* ---------------------------------------------------------- */
/* Cadena de salas: cada una empieza donde termina la anterior.
   (el mapa reproduce el recorrido de las fotos, de túnel en túnel) */
const CHAIN = [
  { id:'A', w:7,    d:42, h:3.0, wall:'tile',   floor:'tile',    ceil:'cyan',  amb:'wet'    }, // OIP-2 túnel cian
  { id:'B', w:20,   d:42, h:3.8, wall:'rest',   floor:'pink',    ceil:'panel', amb:'tile'   }, // OIP-4 restaurante
  { id:'C', w:34,   d:28, h:4.4, wall:'mall',   floor:'marble',  ceil:'panel', amb:'tile'   }, // OIP-5 galería + globo
  { id:'D', w:6,    d:22, h:3.0, wall:'ribbed', floor:'rose',    ceil:'pink',  amb:'carpet' }, // OIP-8 pasillo rosa
  { id:'E', w:10,   d:22, h:3.2, wall:'beige',  floor:'beige',   ceil:'panel', amb:'carpet' }, // OIP-3 dcha máquina
  { id:'F', w:26,   d:42, h:5.0, wall:'tile',   floor:'pool',    ceil:'cyan',  amb:'wet'    }, // OIP-3 izq piscina
  { id:'G', w:24,   d:32, h:6.2, wall:'win',    floor:'pavers',  ceil:'sky',   amb:'tile'   }, // OIP-7 patio
  { id:'H', w:11,   d:46, h:5.4, wall:'conc',   floor:'conc',    ceil:'dark',  amb:'tile'   }, // OIP-6 brutalista
  { id:'I', w:24,   d:62, h:9.5, wall:'hk',     floor:'asphalt', ceil:'night', amb:'tile'   }, // OIP.jpg callejón
];

const ROOMS = {};
const DOORS = [];
(function buildLayout(){
  let z0 = 0;
  let prev = null;
  for (const c of CHAIN){
    const room = {
      x:-c.w/2, z:z0, w:c.w, d:c.d, h:c.h,
      wall:c.wall, floor:c.floor, ceil:c.ceil, amb:c.amb,
    };
    ROOMS[c.id] = room;
    if(prev){
      const w = Math.min(3.2, Math.min(prev.room.w, room.w)*0.62);
      DOORS.push({ a:prev.id, b:c.id, axis:'z', at:z0, from:-w/2, to:w/2, h:Math.min(2.6, Math.min(prev.room.h, room.h)-0.4) });
    }
    prev = { id:c.id, room };
    z0 -= c.d;
  }
})();

const SPAWN = { x:0, yaw:0, z:-6 };

/* ---------------------------------------------------------- */
/*  NIVELES BACKROOMS (tras la cadena de fotos)                */
/*  N1 laberinto amarillo enorme (120x108 m)                   */
/*  N2 laberinto de hormigon oscuro (120x108 m)                */
/*  N3 alcoba con la puerta verde de salida                    */
/* ---------------------------------------------------------- */
const CHAIN_DEPTH = CHAIN.reduce((acc,c)=>acc+c.d, 0);
(function addSectorRooms(){
  const zI = -CHAIN_DEPTH;
  ROOMS.N1 = { x:-60, z:zI,     w:120, d:108, h:3.4, wall:'beige', floor:'beige', ceil:'panel', amb:'carpet', sector:1 };
  ROOMS.N2 = { x:-60, z:zI-108, w:120, d:108, h:4.6, wall:'conc',  floor:'conc',  ceil:'dark',  amb:'tile',   sector:2 };
  ROOMS.N3 = { x:-7,  z:zI-216, w:14,  d:18,  h:3.6, wall:'beige', floor:'beige', ceil:'panel', amb:'carpet', exit:true };
  DOORS.push({ a:'I',  b:'N1', axis:'z', at:zI,     from:-1.7, to:1.7, h:2.7 });
  DOORS.push({ a:'N1', b:'N2', axis:'z', at:zI-108, from:-1.7, to:1.7, h:2.7 });
  DOORS.push({ a:'N2', b:'N3', axis:'z', at:zI-216, from:-1.7, to:1.7, h:2.7 });
})();

function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------- */
/*  MATERIALES                                                 */
/* ---------------------------------------------------------- */
function World(scene, renderer){
  this.scene = scene;
  this.renderer = renderer;
  renderer.localClippingEnabled = true;
  this.images = {};
  this.textures = {};
  this.rooms = {};
  this.doorZones = [];
  this.lights = [];
  this.swayMeshes = [];
  this.entity = null;
  this.entityState = { busy:false, wall:null, room:null, ax:0, az:0, nx:0, nz:0, t0:0, phase:'idle' };
  this.entityCd = 6;
  this.colliders = [];
  this.shiftGates = [];
  this.exitZone = null;
  this._sectorMeta = {};
}

let S_playerX = 0, S_playerZ = 0;

World.prototype.setImages = function(imgs){ this.images = imgs; };
World.prototype.setPlayer = function(x, z){ S_playerX = x; S_playerZ = z; };

World.prototype.tex = function(name){
  if(this.textures[name]) return this.textures[name];
  const img = this.images[name];
  if(!img) return null;
  const t = new THREE.Texture(img);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  this.textures[name] = t;
  return t;
};



/* Mapa de rugosidad: se usa el canal verde de la textura _r */
World.prototype.roughTex = function(name){
  const key = 'rough:' + name;
  if(this.textures[key]) return this.textures[key];
  const img = this.images[name];
  if(!img) return null;
  const t = new THREE.Texture(img);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 2;
  t.needsUpdate = true;
  this.textures[key] = t;
  return t;
};

/**
 * Material PBR. opt:
 *   rx, ry      repetición
 *   color       tinte hex
 *   metal       metalness (def 0)
 *   rough       roughness si no hay mapa
 *   smooth      true => textura de superficie clara (mapa _r)
 *   env         intensidad del reflejo de entorno (def 1)
 *   mirror      repetición espejada
 *   emissive    color emisivo (hex)
 */
World.prototype.mat = function(texName, opt){
  opt = opt || {};
  const onceV = !!opt.onceV;
  // clave de caché: incluye SIEMPRE la repetición (cada paño la necesita distinta).
  // Sin esto, paños de distinto tamaño comparten textura y el batch los mezcla mal.
  const fresh = !!opt._fresh;
  const key = texName + '|' + JSON.stringify(opt) + '|'
            + (opt.rx||1).toFixed(2) + 'x' + (opt.ry||1).toFixed(2) + (onceV?'v':'');
  if(!this._matCache) this._matCache = {};
  if(!fresh && this._matCache[key]) return this._matCache[key];
  const haveSurf = !!(this.images && this.images[texName]);
  const m = new THREE.MeshStandardMaterial({
    metalness: opt.metal != null ? opt.metal : 0.0,
    roughness: opt.rough != null ? opt.rough : 0.62,
    envMapIntensity: opt.env != null ? opt.env : 0.30,
  });
  const t = this.tex(texName);
  if(t){
    const c = t.clone();
    c.needsUpdate = true;
    c.wrapS = c.wrapT = opt.mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    c.repeat.set(opt.rx || 1, opt.ry || 1);
    if(onceV){ c.wrapT = THREE.ClampToEdgeWrapping; c.repeat.y = 1; }
    m.map = c;
  }
  // mapa de normales (con la misma repetición)
  const nkey = texName.endsWith('_n') ? texName : texName + '_n';
  if(this.images && this.images[nkey]){
    const nt = this.tex(nkey);
    if(nt){
      const nc = nt.clone(); nc.needsUpdate = true;
      nc.wrapS = nc.wrapT = opt.mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
      nc.repeat.set(opt.rx || 1, opt.ry || 1);
      if(onceV){ nc.wrapT = THREE.ClampToEdgeWrapping; nc.repeat.y = 1; }
      m.normalMap = nc;
      m.normalScale = new THREE.Vector2(opt.nscale || 1, opt.nscale || 1);
    }
  }
  // mapa de rugosidad
  const rkey = texName + '_r';
  if(this.images && this.images[rkey]){
    const rt = this.roughTex(rkey);
    if(rt){
      const rc = rt.clone(); rc.needsUpdate = true;
      rc.wrapS = rc.wrapT = opt.mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
      rc.repeat.set(opt.rx || 1, opt.ry || 1);
      m.roughnessMap = rc;
      m.roughness = 1.0;      // el mapa manda
    }
  }
  if(opt.emissive != null){
    m.emissive = new THREE.Color(opt.emissive);
    m.emissiveIntensity = opt.emissiveInt != null ? opt.emissiveInt : 1;
  }
  m.color.setHex(opt.color != null ? opt.color : 0xffffff);
  if(!fresh) this._matCache[key] = m;
  return m;
};

/* añade una malla curva; si hay batch activo, la convierte a geometría y la acumula */
World.prototype.addShape = function(parent, geo, mat, x, y, z, rx, ry, rz, sc){
  const m = new THREE.Mesh(geo, mat);
  if(this._batch && parent === this._batchParent){
    m.position.set(x||0, y||0, z||0);
    m.rotation.set(rx||0, ry||0, rz||0);
    if(sc) m.scale.set(sc[0], sc[1], sc[2]);
    m.updateMatrix();
    const g2 = geo.clone();
    g2.applyMatrix4(m.matrix);
    geo.dispose();
    const k = mat.uuid;
    if(!this._batch.has(k)) this._batch.set(k, { mat, geos:[] });
    this._batch.get(k).geos.push(g2);
    return null;
  }
  m.position.set(x||0, y||0, z||0);
  if(rx) m.rotation.x = rx;
  if(ry) m.rotation.y = ry;
  if(rz) m.rotation.z = rz;
  if(sc) m.scale.set(sc[0], sc[1], sc[2]);
  parent.add(m);
  return m;
};

/* acumulador de geometría por material: agrupa cajas en una sola malla */
World.prototype.beginBatch = function(parent){
  this._batch = new Map();   // material.uuid -> {mat, geos:[]}
  this._batchParent = parent || null;
};
World.prototype.commitBatch = function(parent){
  if(!this._batch) return;
  const p = parent || this._batchParent;
  for(const [, entry] of this._batch){
    if(!entry.geos.length) continue;
    let merged = null;
    if(entry.geos.length === 1){
      merged = entry.geos[0];
    } else if(typeof THREE.BufferGeometryUtils !== 'undefined'){
      merged = THREE.BufferGeometryUtils.mergeBufferGeometries(entry.geos, false);
    }
    if(merged){
      const mesh = new THREE.Mesh(merged, entry.mat);
      p.add(mesh);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      entry.geos.forEach(g => { if(g !== merged) g.dispose(); });
    } else {
      for(const g of entry.geos){
        const mesh = new THREE.Mesh(g, entry.mat);
        p.add(mesh);
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
      }
    }
  }
  this._batch = null;
  this._batchParent = null;
};

World.prototype.box = function(parent, w,h,d, x,y,z, mat, rotY, uvScale){
  const scaleUV = (geo)=>{
    if(!uvScale) return geo;
    const uv = geo.attributes.uv;
    for(let i=0;i<uv.count;i++){
      uv.setXY(i, uv.getX(i)*uvScale[0], uv.getY(i)*uvScale[1]);
    }
    uv.needsUpdate = true;
    return geo;
  };
  if(this._batch && parent === this._batchParent){
    const g = scaleUV(new THREE.BoxGeometry(w,h,d));
    if(rotY) g.rotateY(rotY);
    g.translate(x,y,z);
    const k = mat.uuid;
    if(!this._batch.has(k)) this._batch.set(k, { mat, geos:[] });
    this._batch.get(k).geos.push(g);
    return null;
  }
  const m = new THREE.Mesh(scaleUV(new THREE.BoxGeometry(w,h,d)), mat);
  m.position.set(x,y,z);
  if(rotY) m.rotation.y = rotY;
  parent.add(m);
  return m;
};
World.prototype.plane = function(parent, w,h, x,y,z, mat, ry){
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w,h), mat);
  m.position.set(x,y,z);
  if(ry) m.rotation.y = ry;
  parent.add(m);
  return m;
};


/* ============================================================ */
/*  KIT DE DETALLE ARQUITECTÓNICO (aplica a todas las salas)    */
/*  Rodapié con perfil, cornisas, mecanismos, luminarias        */
/*  reales, rociadores, desagües y herrajes.                    */
/* ============================================================ */

/* paleta de materiales de detalle (se cachea por sala) */
World.prototype.detailMats = function(){
  if(this._dmat) return this._dmat;
  this._dmat = {
    white:  this.mat('wall_win', {rx:0.15, ry:0.15, color:0xf2f2ee, env:0.25}),
    cream:  this.mat('wall_rest',{rx:0.15, ry:0.15, color:0xe8e2d4, env:0.25}),
    grey:   this.mat('wall_conc',{rx:0.2,  ry:0.2,  color:0x9a9a94, env:0.3}),
    dark:   this.mat('wall_conc',{rx:0.2,  ry:0.2,  color:0x4a4a46, env:0.25}),
    steel:  new THREE.MeshStandardMaterial({color:0xb8bcc0, metalness:0.85, roughness:0.3, envMapIntensity:1.1}),
    chrome: new THREE.MeshStandardMaterial({color:0xdfe3e6, metalness:0.95, roughness:0.12, envMapIntensity:1.4}),
    alu:    new THREE.MeshStandardMaterial({color:0xa8acb0, metalness:0.7,  roughness:0.42, envMapIntensity:0.9}),
    plastic:new THREE.MeshStandardMaterial({color:0xecebe7, metalness:0.0,  roughness:0.55, envMapIntensity:0.3}),
    brass:  new THREE.MeshStandardMaterial({color:0xc9a86a, metalness:0.9,  roughness:0.35, envMapIntensity:1.0}),
    rubber: new THREE.MeshStandardMaterial({color:0x2a2a2a, metalness:0.0,  roughness:0.9,  envMapIntensity:0.1}),
    glow:   new THREE.MeshStandardMaterial({color:0xffffff, emissive:0xfff6e6, emissiveIntensity:2.4,
             metalness:0, roughness:0.5}),
    glowCool:new THREE.MeshStandardMaterial({color:0xffffff, emissive:0xe6fbff, emissiveIntensity:2.2,
             metalness:0, roughness:0.5}),
    trimDark:new THREE.MeshStandardMaterial({color:0x23282a, metalness:0.3, roughness:0.5, envMapIntensity:0.4}),
  };
  return this._dmat;
};

/* rodapié perfilado: alma + remate superior biselado */
World.prototype.addSkirting = function(g, x0, z0, x1, z1, matBody){
  const dm = this.detailMats();
  const dx = x1-x0, dz = z1-z0;
  const len = Math.hypot(dx,dz);
  const ang = Math.atan2(dx, dz);
  const mx = (x0+x1)/2, mz = (z0+z1)/2;
  // alma 9 cm
  this.box(g, 0.035, 0.09, len, mx, 0.045, mz, matBody || dm.cream, ang);
  // remate con bisel (más saliente)
  this.box(g, 0.055, 0.018, len, mx, 0.099, mz, matBody || dm.cream, ang);
  // junta inferior oscura
  this.box(g, 0.042, 0.008, len, mx, 0.004, mz, dm.trimDark, ang);
};

/* cornisas en los cuatro lados + moldura de techo */
World.prototype.addCornice = function(g, r){
  const E = 0.018, yB = r.h - 0.055;
  const segs = [
    [r.x+E, r.z-E, r.x+r.w-E, r.z-E],
    [r.x+E, r.z-r.d+E, r.x+r.w-E, r.z-r.d+E],
    [r.x+E, r.z-E, r.x+E, r.z-r.d+E],
    [r.x+r.w-E, r.z-E, r.x+r.w-E, r.z-r.d+E],
  ];
  for(const [x0,z0,x1,z1] of segs){
    const dx = x1-x0, dz = z1-z0, len = Math.hypot(dx,dz);
    const ang = Math.atan2(dx,dz), mx=(x0+x1)/2, mz=(z0+z1)/2;
    this.box(g, 0.05, 0.028, len, mx, yB, mz, this._dm.cornice, ang);
    this.box(g, 0.03, 0.012, len, mx, yB+0.02, mz, this._dm.cornice, ang);
  }
};

/* mecanismo eléctrico: placa + tecla o enchufe */
World.prototype.addSwitch = function(g, x, y, z, rotY, kind){
  const dm = this.detailMats();
  const k = kind || 'switch';
  if(k === 'switch'){
    this.box(g, 0.012, 0.088, 0.088, x, y, z, dm.plastic, rotY);       // placa
    this.box(g, 0.018, 0.052, 0.062, x, y, z, dm.white, rotY);         // tecla
  } else if(k === 'socket'){
    this.box(g, 0.012, 0.088, 0.145, x, y, z, dm.plastic, rotY);       // placa doble
    this.box(g, 0.016, 0.033, 0.033, x, y+0.018, z-0.036, dm.trimDark, rotY);
    this.box(g, 0.016, 0.033, 0.033, x, y+0.018, z+0.036, dm.trimDark, rotY);
  } else { // registro / caja de derivación
    this.box(g, 0.016, 0.12, 0.16, x, y, z, dm.grey, rotY);
  }
};

/* tira LED lineal con carcasa de aluminio y difusor */
World.prototype.addLightStrips = function(g, r, dir, n, mat){
  const baseY = r.h - 0.045;
  const cx = r.x + r.w/2, cz = r.z - r.d/2;
  for(let i=0;i<n;i++){
    if(dir === 'z'){
      const zz = r.z - (i+0.5)*(r.d/n);
      const xx = cx;
      this.box(g, 1.7, 0.06, 0.13, xx, baseY, zz, mat.alu);
      this.box(g, 1.64, 0.045, 0.09, xx, baseY-0.032, zz, mat.glow);
    } else {
      const xx = r.x + (i+0.5)*(r.w/n);
      const zz = cz;
      this.box(g, 0.13, 0.06, 1.7, xx, baseY, zz, mat.alu);
      this.box(g, 0.09, 0.045, 1.64, xx, baseY-0.032, zz, mat.glow);
    }
  }
};

/* luminaria industrial (campana) con punto de luz */
World.prototype.addPendant = function(g, x, z, r, color, intensity, hang){
  const dm = this.detailMats();
  const top = r.h;
  const len = hang || 0.55;
  this.box(g, 0.012, len, 0.012, x, top-len/2, z, dm.dark);
  const shade = this.addShape(g, new THREE.ConeGeometry(0.34, 0.26, 16, 1, true), dm.alu, x, top-len-0.13, z);
  if(shade) shade.material.side = THREE.DoubleSide;
  const bulbMat = new THREE.MeshStandardMaterial({color:0xffffff, emissive:color, emissiveIntensity:3.2, roughness:0.4});
  this.addShape(g, new THREE.SphereGeometry(0.075, 10, 8), bulbMat, x, top-len-0.24, z);
  const L = new THREE.PointLight(color, intensity || 0.85, 9, 1.7);
  L.position.set(x, top-len-0.3, z);
  g.add(L);
  if(!this._detailLights) this._detailLights = [];
  this._detailLights.push(L);
};

/* rociador antiincendios */
World.prototype.addSprinkler = function(g, x, z, r){
  const dm = this.detailMats();
  this.box(g, 0.018, 0.055, 0.018, x, r.h-0.075, z, dm.brass);
  this.box(g, 0.05, 0.008, 0.05, x, r.h-0.102, z, dm.brass);
};

/* difusor de aire acondicionado (rejilla) */
World.prototype.addVent = function(g, x, z, r, w, d){
  const dm = this.detailMats();
  const W = w || 0.55, D = d || 0.55;
  this.box(g, W, 0.035, D, x, r.h-0.06, z, dm.alu);
  const lw = W-D*0;
  for(let i=0;i<3;i++){
    this.box(g, W*0.9, 0.008, 0.035, x, r.h-0.08, z-D/2+0.09+i*(D-0.18)/2, dm.dark);
  }
};

/* desagüe de suelo */
World.prototype.addDrain = function(g, x, z, y){
  const dm = this.detailMats();
  this.box(g, 0.22, 0.008, 0.22, x, (y||0.012), z, dm.trimDark);
  for(let i=0;i<4;i++){
    this.box(g, 0.19, 0.01, 0.012, x, (y||0.012)+0.004, z-0.06+i*0.04, dm.steel);
  }
};

/* pasamanos de acero */
World.prototype.addHandrail = function(g, x, z0, z1, y, side){
  const dm = this.detailMats();
  const len = Math.abs(z1-z0), cz = (z0+z1)/2;
  this.addShape(g, new THREE.CylinderGeometry(0.028, 0.028, len, 10), dm.steel, x, y, cz, Math.PI/2, 0, 0);
  const n = Math.max(2, Math.round(len/1.8));
  for(let i=0;i<n;i++){
    const zz = z0 + (i+0.5)*(z1-z0)/n;
    this.box(g, 0.02, 0.05, 0.02, x + (side||0.04)*(side<0?1:-1), y-0.03, zz, dm.steel);
    this.addShape(g, new THREE.CylinderGeometry(0.014, 0.014, 0.07, 8), dm.steel,
      x + (side||0.04)*0.5*(side<0?1:-1), y-0.055, zz, 0, 0, Math.PI/2);
  }
};

/* barandilla con montantes y doble travesaño */
World.prototype.addRailing = function(g, x0, z0, x1, z1, yTop, mat){
  const dm = this.detailMats();
  const len = Math.hypot(x1-x0, z1-z0), ang = Math.atan2(x1-x0, z1-z0);
  const mx=(x0+x1)/2, mz=(z0+z1)/2;
  const rm = mat || dm.steel;
  [yTop, yTop-0.5].forEach((y, idx)=>{
    this.addShape(g, new THREE.CylinderGeometry(idx?0.02:0.03, idx?0.02:0.03, len, 10), rm,
      mx, y, mz, Math.PI/2, 0, ang);
  });
  const n = Math.max(2, Math.round(len/1.5));
  for(let i=0;i<=n;i++){
    const t2 = i/n;
    this.box(g, 0.028, yTop, 0.028, x0+(x1-x0)*t2, yTop/2, z0+(z1-z0)*t2, rm);
  }
};

/* puerta de servicio cerrada con herrajes (marco + hoja + manilla) */
World.prototype.addDoor = function(g, x, z, w, h, rotY, mat, side){
  const dm = this.detailMats();
  const ang = rotY || 0;
  // marco
  this.box(g, 0.07, h+0.04, 0.14, x - Math.cos(ang)*w/2, (h+0.04)/2, z + Math.sin(ang)*w/2, mat || dm.cream, ang);
  this.box(g, 0.07, h+0.04, 0.14, x + Math.cos(ang)*w/2, (h+0.04)/2, z - Math.sin(ang)*w/2, mat || dm.cream, ang);
  this.box(g, w+0.14, 0.07, 0.14, x, h+0.04, z, mat || dm.cream, ang);
  // hoja
  this.box(g, w, h, 0.045, x, h/2, z, mat || dm.cream, ang);
  // manilla
  const hx = x + Math.cos(ang)*(w/2-0.16), hz = z - Math.sin(ang)*(w/2-0.16);
  this.addShape(g, new THREE.SphereGeometry(0.028, 10, 8), dm.chrome,
    hx + Math.sin(ang)*(side||0.05), 1.02, hz + Math.cos(ang)*(side||0.05));
  // placa de manilla
  this.box(g, 0.02, 0.09, 0.05, hx + Math.sin(ang)*(side||0.05), 1.02, hz + Math.cos(ang)*(side||0.05), dm.alu, ang);
  // bisagras
  for(const yy of [0.35, 1.05, 1.75]){
    this.box(g, 0.045, 0.09, 0.02, x - Math.cos(ang)*(w/2-0.04), yy, z + Math.sin(ang)*(w/2-0.04), dm.steel, ang);
  }
  // bocallave
  this.box(g, 0.035, 0.075, 0.014, hx + Math.sin(ang)*(side||0.05), 0.93, hz + Math.cos(ang)*(side||0.05), dm.chrome, ang);
  // patas metálicas en la base de la hoja
  this.box(g, w-0.14, 0.13, 0.052, x, 0.065, z, dm.steel, ang);
  // barra antipánico (solo puertas anchas de paso)
  if(w >= 1.1){
    const bx = x + Math.sin(ang)*(side||0.08), bz = z + Math.cos(ang)*(side||0.08);
    this.addShape(g, new THREE.CylinderGeometry(0.019,0.019,w-0.30,10), dm.chrome, bx, 1.02, bz, 0, ang, Math.PI/2);
    for(const sg of [-1,1]){
      this.box(g, 0.05, 0.09, 0.05, x+Math.cos(ang)*sg*(w*0.28)+Math.sin(ang)*(side||0.04), 1.02,
               z-Math.sin(ang)*sg*(w*0.28)+Math.cos(ang)*(side||0.04), dm.chrome, ang);
    }
  }
  // cierrapuertas hidráulico arriba
  const tx = x + Math.cos(ang)*(w*0.30), tz = z - Math.sin(ang)*(w*0.30);
  this.box(g, 0.30, 0.055, 0.055, tx, h-0.13, tz, dm.alu, ang);
  this.box(g, 0.06, 0.10, 0.06, tx - Math.cos(ang)*0.30, h-0.13, tz + Math.sin(ang)*0.30, dm.dark, ang);
};

/* letrero de SALIDA con marco y verde encendido */
World.prototype.addExitSign = function(g, x, y, z, rotY){
  const dm = this.detailMats();
  const green = new THREE.MeshStandardMaterial({color:0x0d2a14, emissive:0x2ed35c, emissiveIntensity:2.2, roughness:0.4});
  this.box(g, 0.36, 0.17, 0.055, x, y, z, dm.dark, rotY);
  this.box(g, 0.31, 0.13, 0.012, x, y, z + 0.033, green, rotY);
  this.box(g, 0.40, 0.035, 0.07, x, y+0.10, z, dm.alu, rotY);   // soporte corto al techo/pared
};

/* papelera cilíndrica con bolsa asomando */
World.prototype.addBin = function(g, x, z, rotY){
  const dm = this.detailMats();
  const binM = new THREE.MeshStandardMaterial({color:0x4a4e50, metalness:0.55, roughness:0.45, envMapIntensity:0.7});
  const bag  = new THREE.MeshStandardMaterial({color:0x1c1e20, roughness:0.35, metalness:0.05, envMapIntensity:0.5});
  this.addShape(g, new THREE.CylinderGeometry(0.16, 0.13, 0.42, 16, 1, true), binM, x, 0.21, z);
  this.addShape(g, new THREE.CylinderGeometry(0.145,0.145,0.02, 16), bag, x, 0.43, z);
  this.box(g, 0.26, 0.03, 0.26, x, 0.015, z, binM, rotY);       // base
};

/* cuadro de luz con diferenciales */
World.prototype.addBreakerPanel = function(g, x, y, z, rotY){
  const dm = this.detailMats();
  this.box(g, 0.09, 0.42, 0.32, x, y, z, dm.grey, rotY);
  this.box(g, 0.10, 0.36, 0.26, x, y, z, dm.white, rotY);
  for(let i=0;i<5;i++){
    this.box(g, 0.012, 0.028, 0.05, x, y-0.14+i*0.035, z-0.02, dm.dark, rotY);
  }
};

/* detalle arquitectónico completo de una sala */
World.prototype.addRoomDetails = function(g, r, id){
  const dm = this.detailMats();
  const cx = r.x + r.w/2, cz = r.z - r.d/2;
  const wall = r.wall;   // tipo de pared

  /* materiales según acabado */
  const isTile = (wall === 'tile');
  const isHk   = (wall === 'hk');
  const isConc = (wall === 'conc');
  const isWin  = (wall === 'win');
  const isMall = (wall === 'mall');

  const skirtMat = isTile ? this.mat('tile_cyan', {rx:0.2, ry:0.06, color:0x7fb8b0}) :
                  isHk   ? dm.dark : isConc ? dm.grey : dm.cream;
  const corniceMat = isTile ? this.mat('tile_cyan', {rx:0.2, ry:0.05, color:0x7fb8b0}) :
                     isConc ? dm.grey : dm.cream;
  this._dm = { cornice: corniceMat };

  /* 1. rodapié perfilado en los 4 lados (0.10 m) */
  const I = r.x+0.33, I2 = r.x+r.w-0.33, Z = r.z-0.33, Z2 = r.z-r.d+0.33;
  this.addSkirting(g, I, Z, I2, Z, skirtMat);
  this.addSkirting(g, I, Z2, I2, Z2, skirtMat);
  this.addSkirting(g, I, Z, I, Z2, skirtMat);
  this.addSkirting(g, I2, Z, I2, Z2, skirtMat);

  /* 2. cornisa de techo (salvo callejón) */
  if(!isHk) this.addCornice(g, r);

  /* 3. luminarias reales según ambiente */
  if(id === 'A' || id === 'F'){
    // tiras LED frías en el techo
    this.addLightStrips(g, r, 'z', Math.max(3, Math.round(r.d/3.4)), dm);
  } else if(isConc || id === 'H'){
    this.addLightStrips(g, r, 'z', 4, dm);
    this.addPendant(g, cx-2.0, cz-6, r, 0xfff0d8, 0.55, 0.75);
    this.addPendant(g, cx+2.0, cz+5, r, 0xfff0d8, 0.55, 0.75);
  } else if(id === 'I'){
    // farolas colgadas sobre el callejón
    for(let i=0;i<3;i++){
      this.addPendant(g, cx, r.z-6-i*10, r, 0xffe2b0, 0.7, 0.9);
    }
  } else {
    this.addLightStrips(g, r, 'z', Math.max(2, Math.round(r.d/6)), dm);
  }

  /* 4. rociadores cada 4 m */
  const nSpr = Math.max(1, Math.floor(r.d/4.5));
  for(let i=0;i<nSpr;i++){
    const zz = r.z - (i+0.5)*(r.d/nSpr);
    this.addSprinkler(g, cx - r.w*0.22, zz, r);
    this.addSprinkler(g, cx + r.w*0.22, zz, r);
  }

  /* 5. rejillas de ventilación */
  this.addVent(g, cx, r.z - r.d*0.22, r);
  this.addVent(g, cx, r.z - r.d*0.72, r);

  /* 6. mecanismos en las paredes largas */
  const nSw = Math.max(1, Math.round(r.d/9));
  for(let i=0;i<nSw;i++){
    const zz = r.z - (i+0.6)*(r.d/nSw);
    this.addSwitch(g, r.x+0.36, 1.12, zz, Math.PI/2, 'switch');
    this.addSwitch(g, r.x+r.w-0.36, 1.12, zz, -Math.PI/2, 'socket');
  }
  // cuadro eléctrico junto a la entrada
  if(!isHk) this.addBreakerPanel(g, r.x+r.w-0.37, 1.65, r.z-1.6, -Math.PI/2);

  /* 7. detalles por tipo de sala */
  if(id === 'A' || id === 'F'){
    this.addDrain(g, cx+1.1, cz-3, 0.012);
    this.addDrain(g, cx-1.1, cz+6, 0.012);
    if(id === 'F') this.addHandrail(g, r.x+0.62, cz-4, cz+5, 1.0, 1);
  }
  if(id === 'B'){
    // pasamanos de latón junto al mostrador
    this.addHandrail(g, cx-2.4, cz-4.2, cz+4.2, 1.05, -1);
  }
  if(id === 'C'){
    // barandilla baja de cristal alrededor del expositor del globo
    const balGlass = new THREE.MeshStandardMaterial({color:0xdfeef0, metalness:0.05, roughness:0.05,
      transparent:true, opacity:0.20, envMapIntensity:1.8, side:THREE.DoubleSide});
    const balFrame = new THREE.MeshStandardMaterial({color:0xb9a270, metalness:0.85, roughness:0.3, envMapIntensity:1.1});
    const bx = 1.45, bz = 1.45;
    const y0 = 0.0, y1 = 0.46;
    // cuatro paneles de cristal
    this.box(g, bx*2, y1-y0, 0.02, cx, (y0+y1)/2, cz+1.2-bz, balGlass);
    this.box(g, bx*2, y1-y0, 0.02, cx, (y0+y1)/2, cz+1.2+bz, balGlass);
    this.box(g, 0.02, y1-y0, bz*2, cx-bx, (y0+y1)/2, cz+1.2, balGlass);
    this.box(g, 0.02, y1-y0, bz*2, cx+bx, (y0+y1)/2, cz+1.2, balGlass);
    // marcos superior e inferior
    for(const yy of [y1, 0.02]){
      this.box(g, bx*2+0.04, 0.035, 0.045, cx, yy, cz+1.2-bz, balFrame);
      this.box(g, bx*2+0.04, 0.035, 0.045, cx, yy, cz+1.2+bz, balFrame);
      this.box(g, 0.045, 0.035, bz*2+0.04, cx-bx, yy, cz+1.2, balFrame);
      this.box(g, 0.045, 0.035, bz*2+0.04, cx+bx, yy, cz+1.2, balFrame);
    }
    // montantes en las esquinas
    for(const [sx,sz] of [[-1,-1],[-1,1],[1,-1],[1,1]]){
      this.box(g, 0.045, y1, 0.045, cx+sx*bx, y1/2, cz+1.2+sz*bz, balFrame);
    }
  }
  if(id === 'H'){
    // pasamanos en la pared oeste
    this.addHandrail(g, r.x+0.62, r.z-4, r.z-r.d+4, 1.0, 1);
  }
  if(id === 'I'){
    // canaleta de desagüe en el centro + tapas de registro
    this.box(g, 0.28, 0.02, r.d-4, cx, 0.011, cz, dm.trimDark);
    for(let i=0;i<4;i++){
      this.addDrain(g, cx, cz-(i-1.5)*7, 0.012);
    }
  }
  if(id === 'A'){
    // puerta de mantenimiento al fondo del túnel + rejilla de ventilación baja
    this.addDoor(g, r.x+r.w-0.38, r.z-r.d+1.2, 0.85, 2.0, -Math.PI/2, dm.grey, 1);
  }
  if(id === 'B'){
    // puerta batiente de cocina junto al mostrador
    this.addDoor(g, r.x+r.w-0.38, r.z-r.d+2.2, 0.95, 2.05, -Math.PI/2, dm.cream, 1);
  }
  if(id === 'D'){
    // puerta al fondo del pasillo rosa
    this.addDoor(g, r.x+r.w-0.36, r.z-r.d+0.9, 0.9, 2.0, -Math.PI/2, dm.cream, 1);
  }
  if(id === 'I'){
    // puertas metálicas de trastienda + buzón de correos en la fachada
    this.addDoor(g, r.x+0.42, r.z-8, 1.0, 2.2, Math.PI/2, dm.dark, 1);
    this.addDoor(g, r.x+r.w-0.42, r.z-21, 1.0, 2.2, -Math.PI/2, dm.dark, 1);
  }
  if(id === 'E'){
    // puertas de servicio a los lados
    this.addDoor(g, r.x+0.42, cz-3.2, 0.9, 2.05, Math.PI/2, dm.cream, 1);
    this.addDoor(g, r.x+r.w-0.42, cz+2.6, 0.9, 2.05, -Math.PI/2, dm.cream, 1);
  }
  if(id === 'G'){
    // puertas dobles al jardín en la pared norte
    this.addDoor(g, cx-2.2, r.z+0.02, 1.6, 2.35, 0, dm.white, -1);
    this.addDoor(g, cx+2.2, r.z+0.02, 1.6, 2.35, 0, dm.white, -1);
  }
  if(isMall){
    // topes de goma en la pared baja + bandeja de techo
    this.box(g, 0.16, 0.05, r.d-3, r.x+0.55, 0.03, cz, dm.rubber);
    this.box(g, 0.16, 0.05, r.d-3, r.x+r.w-0.55, 0.03, cz, dm.rubber);
  }
  if(isWin){
    // canalón y remate de la fachada interior
    this.box(g, 0.1, 0.06, r.d-1, r.x+0.55, 0.045, cz, dm.grey);
  }

  /* 8. papeleras y extintores */
  if(id !== 'I'){
    this.addBin(g, r.x+r.w-1.1, r.z-1.0);
    this.addBin(g, r.x+1.1, r.z-r.d+1.0);
  } else {
    this.addBin(g, r.x+2.6, r.z-4.5);
    this.addBin(g, r.x+r.w-2.4, r.z-16);
  }
  // extintor rojo con soporte en la pared oeste
  const extM = new THREE.MeshStandardMaterial({color:0xa8201c, roughness:0.35, metalness:0.35, envMapIntensity:0.8});
  this.addShape(g, new THREE.CylinderGeometry(0.085, 0.085, 0.46, 14), extM, r.x+0.42, 1.05, r.z-2.6);
  this.addShape(g, new THREE.CylinderGeometry(0.035, 0.035, 0.10, 10), dm.dark, r.x+0.42, 1.33, r.z-2.6);
  this.box(g, 0.03, 0.34, 0.20, r.x+0.35, 1.05, r.z-2.6, dm.dark);   // soporte

  this._dm = null;
};

/* ---------------------------------------------------------- */
/*  CONSTRUCCIÓN                                               */
/* ---------------------------------------------------------- */
World.prototype.build = function(){
  for(const id in ROOMS) this.buildRoom(id, ROOMS[id]);
  for(const d of DOORS) this.buildDoorFrame(d);
  if(typeof this.buildSectors === 'function') this.buildSectors();
  this.buildEntity();
  return this;
};

World.prototype.wallGaps = function(roomId, side){
  const r = ROOMS[roomId];
  const gaps = [];
  for(const d of DOORS){
    if(d.a !== roomId && d.b !== roomId) continue;
    if(side === 'north' && d.axis === 'z' && d.at === r.z)    gaps.push([d.from, d.to]);
    if(side === 'south' && d.axis === 'z' && d.at === r.z - r.d) gaps.push([d.from, d.to]);
    if(side === 'west'  && d.axis === 'x' && d.at === r.x)    gaps.push([d.from, d.to]);
    if(side === 'east'  && d.axis === 'x' && d.at === r.x + r.w) gaps.push([d.from, d.to]);
  }
  return gaps;
};

World.prototype.doorH = function(roomId, side){
  const r = ROOMS[roomId];
  for(const d of DOORS){
    if(d.a !== roomId && d.b !== roomId) continue;
    if(side === 'north' && d.axis === 'z' && d.at === r.z) return d.h;
    if(side === 'south' && d.axis === 'z' && d.at === r.z - r.d) return d.h;
    if(side === 'west'  && d.axis === 'x' && d.at === r.x) return d.h;
    if(side === 'east'  && d.axis === 'x' && d.at === r.x + r.w) return d.h;
  }
  return 2.5;
};

World.prototype.buildRoom = function(id, r){
  const g = new THREE.Group();
  this.scene.add(g);
  this.rooms[id] = { def:r, group:g };

  /* ---------- SUPERFICIES PBR (assets/surf) ----------
     Cada textura cubre un tamaño real en metros (tileM), así la
     repetición se calcula por superficie y nada queda estirado. */
  const wallTex = {
    tile:  ['tile_cyan',   {tileM:2.6, rx:1, ry:1, env:0.75, metal:0.0}],
    rest:  ['wall_rest',   {tileM:3.2, rx:1, ry:1, env:0.30, onceV:true}],
    mall:  ['wall_mall',   {tileM:4.0, rx:1, ry:1, env:0.35, onceV:true}],
    ribbed:['wall_ribbed', {tileM:2.8, rx:1, ry:1, env:0.35}],
    beige: ['wall_beige',  {tileM:3.0, rx:1, ry:1, env:0.30, onceV:true}],
    win:   ['wall_win',    {tileM:4.0, rx:1, ry:1, env:0.35, onceV:true}],
    conc:  ['wall_conc',   {tileM:5.0, rx:1, ry:1, env:0.35}],
    hk:    ['wall_hk',     {tileM:5.5, rx:1, ry:1, env:0.40}],
  }[r.wall];

  const fTex = {
    tile:   ['tile_pool',    {tileM:2.6,  rx:1, ry:1, env:0.9, metal:0.05, color:0xdfeee9}],
    pink:   ['floor_pink',   {tileM:4.8,  rx:1, ry:1, env:0.55}],
    marble: ['floor_marble', {tileM:2.4,  rx:1, ry:1, env:1.1}],
    rose:   ['floor_rose',   {tileM:2.2,  rx:1, ry:1, env:0.5}],
    beige:  ['floor_beige',  {tileM:2.2,  rx:1, ry:1, env:0.5}],
    pool:   ['tex_water',    {tileM:3.0,  rx:1, ry:1, color:0x9fd8cf, env:1.2, rough:0.05, metal:0.1}],
    pavers: ['floor_pavers', {tileM:3.6,  rx:1, ry:1, env:0.45}],
    conc:   ['floor_conc',   {tileM:4.0,  rx:1, ry:1, env:0.75}],
    asphalt:['floor_asphalt',{tileM:5.0,  rx:1, ry:1, env:0.9}],
  }[r.floor];

  const cTex = {
    cyan:  ['ceil_panel', {tileM:3.6, rx:1, ry:1, color:0xbde8e2, env:0.25}],
    panel: ['ceil_panel', {tileM:3.6, rx:1, ry:1, env:0.25}],
    pink:  ['ceil_fiber', {tileM:3.0, rx:1, ry:1, color:0xe8c6be, env:0.2}],
    sky:   ['ceil_fiber', {tileM:3.0, rx:1, ry:1, color:0x8c9aa0, env:0.25}],
    dark:  ['ceil_fiber', {tileM:3.0, rx:1, ry:1, color:0x6a665c, env:0.3}],
    night: ['ceil_fiber', {tileM:3.0, rx:1, ry:1, color:0x323a3e, env:0.35}],
  }[r.ceil];

  const cx = r.x + r.w/2, cz = r.z - r.d/2;
  const T = 0.3;              // grosor de pared

  /* helper: repetición por tamaño real del paño (m) */
  /* material compartido por textura; la escala va horneada en las UVs.
     Así una sala usa ~1 material por acabado en vez de 40 shaders. */
  const surfaceMat = (spec)=>{
    const o = Object.assign({}, spec[1]);
    delete o.tileM; delete o.rx; delete o.ry; delete o._fresh;
    return this.mat(spec[0], o);   // cacheado: 1 material por textura+tinte
  };
  const uvFor = (spec, w, h)=>{
    const tm = spec[1].tileM || 3.0;
    return [Math.max(0.05, w/tm), Math.max(0.05, (spec[1].onceV ? tm : h)/tm)];
  };

  /* se acumulan las cajas de la sala y se fusionan por material */
  this.beginBatch(g);

  /* suelo y techo (UV con densidad real) */
  this.box(g, r.w, 0.2, r.d, cx, -0.1, cz, surfaceMat(fTex), 0, uvFor(fTex, r.w, r.d));
  const ceilM = surfaceMat(cTex);
  this.box(g, r.w, 0.2, r.d, cx, r.h+0.1, cz, ceilM, 0, uvFor(cTex, r.w, r.d));

  /* paredes con huecos de puerta */
  const mkWalls = (side)=>{
    const horiz = (side==='north'||side==='south');
    const len = horiz ? r.w : r.d;
    const gaps = this.wallGaps(id, side);
    const dh = this.doorH(id, side);
    const start = horiz ? r.x : r.z - r.d;
    const fixed = side==='north' ? r.z : side==='south' ? r.z - r.d : side==='west' ? r.x : r.x + r.w;
    // un único material de pared por sala; la escala va en las UV del paño
    const wallMat = surfaceMat(wallTex);
    const mkmat = ()=> wallMat;

    const pieces = [];
    let cursor = start;
    const sorted = gaps.slice().sort((p,q)=>p[0]-q[0]);
    for(const gp of sorted){
      if(gp[0] > cursor) pieces.push([cursor, gp[0], 0, r.h]);
      // lintel sobre la puerta
      pieces.push([gp[0], gp[1], dh, r.h]);
      cursor = gp[1];
    }
    if(cursor < start+len) pieces.push([cursor, start+len, 0, r.h]);

    for(const p of pieces){
      const pw = p[1]-p[0], ph = p[3]-p[2];
      if(pw <= 0.01 || ph <= 0.01) continue;
      const c = (p[0]+p[1])/2, yc = p[2]+ph/2;
      const uv = uvFor(wallTex, pw, ph);
      if(horiz) this.box(g, pw, ph, T, c, yc, fixed, mkmat(), 0, uv);
      else      this.box(g, T, ph, pw, fixed, yc, c, mkmat(), 0, uv);
    }
  };
  mkWalls('north'); mkWalls('south'); mkWalls('west'); mkWalls('east');

  /* zócalo (da vida a las paredes) */
  const skirtOpt = Object.assign({}, wallTex[1]);
  delete skirtOpt.tileM;
  const skirt = this.mat(wallTex[0], Object.assign(skirtOpt, {rx:r.w/2, ry:0.12, color:0x8a8a82}));
  const sk = 0.09;
  this.box(g, r.w, sk, 0.06, cx, sk/2, r.z-0.18, skirt);
  this.box(g, r.w, sk, 0.06, cx, sk/2, r.z-r.d+0.18, skirt);
  this.box(g, 0.06, sk, r.d, r.x+0.18, sk/2, cz, skirt);
  this.box(g, 0.06, sk, r.d, r.x+r.w-0.18, sk/2, cz, skirt);

  /* luz base de cada sala: punto de luz real + tiras luminosas */
  const amb = ({ A:0xcffcf2, B:0xfff0dc, C:0xfff6ea, D:0xffddd2, E:0xfdf3cf, F:0xd6fff0, G:0xdfe8ea, H:0xe6d8b8, I:0xcfd8d4, N1:0xffe9b0, N2:0xc8d2d6, N3:0xd8ffe2 })[id] || 0xe8e2cc;
  const pl = new THREE.PointLight(amb, 1.05, Math.max(r.w, r.d)*1.35, 1.6);
  pl.position.set(cx, r.h-0.7, cz);
  g.add(pl);
  const stripMat = new THREE.MeshBasicMaterial({ color:amb });
  const ambHex = new THREE.Color(amb);
  this.lights.push({ room:id, color:amb, light:pl, base:1.05, strip:stripMat, ambHex:ambHex });
  const nStrip = Math.max(2, Math.round(r.d/7));
  for(let i=0;i<nStrip;i++){
    const zz = r.z - (i+0.5)*(r.d/nStrip);
    this.box(g, Math.min(2.2, r.w*0.4), 0.05, 0.24, cx + (Math.random()-0.5)*Math.min(2, r.w*0.3), r.h-0.04, zz, stripMat);
  }

  /* decoración específica de cada foto */
  const decor = {
    A: this.decorA, B: this.decorB, C: this.decorC, D: this.decorD, E: this.decorE,
    F: this.decorF, G: this.decorG, H: this.decorH, I: this.decorI,
  }[id];
  if(decor) decor.call(this, g, r);

  /* detalle arquitectónico fino común a todas las salas */
  this.addRoomDetails(g, r, id);

  /* fusionar toda la geometría de la sala por material (1 malla por material) */
  this.commitBatch(g);
};

/* -------- marcos de puerta -------- */
World.prototype.buildDoorFrame = function(d){
  const g = new THREE.Group();
  this.scene.add(g);
  const trim = new THREE.MeshStandardMaterial({color:0x2a2f2c, metalness:0.35, roughness:0.5, envMapIntensity:0.6});
  const trimLight = new THREE.MeshStandardMaterial({color:0x8d948c, metalness:0.1, roughness:0.55, envMapIntensity:0.4});
  const sillMat = new THREE.MeshStandardMaterial({color:0x8a8f8a, metalness:0.6, roughness:0.35, envMapIntensity:0.7});
  const jamb = 0.12;
  if(d.axis === 'z'){
    const w = d.to-d.from;
    this.box(g, jamb, d.h, 0.44, d.from, d.h/2, d.at, trim);
    this.box(g, jamb, d.h, 0.44, d.to,   d.h/2, d.at, trim);
    // tapajuntas en ambos lados de la jamba
    this.box(g, 0.035, d.h, 0.50, d.from-0.075, d.h/2, d.at, trimLight);
    this.box(g, 0.035, d.h, 0.50, d.to+0.075,   d.h/2, d.at, trimLight);
    this.box(g, w+jamb, jamb, 0.44, (d.from+d.to)/2, d.h, d.at, trim);
    this.box(g, w+0.29, 0.035, 0.50, (d.from+d.to)/2, d.h+0.095, d.at, trimLight);
    // umbral
    this.box(g, w+0.05, 0.012, 0.46, (d.from+d.to)/2, 0.006, d.at, sillMat);
    // señal de SALIDA pegada al dintel, a ambos lados
    this.addExitSign(g, (d.from+d.to)/2, d.h+0.30, d.at-0.30, 0);
    this.addExitSign(g, (d.from+d.to)/2, d.h+0.30, d.at+0.30, 0);
    this.doorZones.push({ x0:d.from, x1:d.to, z0:d.at-0.6, z1:d.at+0.6 });
  } else {
    const w = d.to-d.from;
    this.box(g, 0.44, d.h, jamb, d.at, d.h/2, d.from, trim);
    this.box(g, 0.44, d.h, jamb, d.at, d.h/2, d.to,   trim);
    this.box(g, 0.50, d.h, 0.035, d.at, d.h/2, d.from-0.075, trimLight);
    this.box(g, 0.50, d.h, 0.035, d.at, d.h/2, d.to+0.075,   trimLight);
    this.box(g, 0.44, jamb, w+jamb, d.at, d.h, (d.from+d.to)/2, trim);
    this.box(g, 0.50, 0.035, w+0.29, d.at, d.h+0.095, (d.from+d.to)/2, trimLight);
    this.box(g, 0.46, 0.012, w+0.05, d.at, 0.006, (d.from+d.to)/2, sillMat);
    this.addExitSign(g, d.at-0.30, d.h+0.30, (d.from+d.to)/2, Math.PI/2);
    this.addExitSign(g, d.at+0.30, d.h+0.30, (d.from+d.to)/2, Math.PI/2);
    this.doorZones.push({ x0:d.at-0.6, x1:d.at+0.6, z0:d.from, z1:d.to });
  }
};

/* ============================================================ */
/*  DECORACIÓN POR FOTO                                         */
/* ============================================================ */

/* A — túnel de azulejos cian (OIP-2) */
World.prototype.decorA = function(g, r){
  const cx = r.x + r.w/2;
  // franja oscura horizontal de azulejo (como en la foto)
  const stripe = this.mat('tile_cyan', {rx:r.d/2, ry:0.1, color:0x2c6a64});
  this.box(g, 0.05, 0.16, r.d, r.x+0.16, 1.15, r.z-r.d/2, stripe);
  this.box(g, 0.05, 0.16, r.d, r.x+r.w-0.16, 1.15, r.z-r.d/2, stripe);
  // apliques
  const sconce = new THREE.MeshBasicMaterial({ color:0xd8fff8 });
  for(let i=0;i<3;i++){
    const z = r.z - 4 - i*6.5;
    this.box(g, 0.08, 0.4, 0.16, r.x+0.2, 2.1, z, sconce);
    this.box(g, 0.08, 0.4, 0.16, r.x+r.w-0.2, 2.1, z, sconce);
  }
  // banco bajo al fondo (la foto tiene un banco en la escalera)
  this.box(g, 1.1, 0.08, 0.4, r.x+1.1, 0.46, r.z-r.d+1.4, this.mat('tile_cyan', {rx:1, ry:0.2, color:0x8ad8cc}));
};

/* B — restaurante de damero rosa (OIP-4) */
World.prototype.decorB = function(g, r){
  const cx = r.x + r.w/2, cz = r.z - r.d/2;

  /* MOSTRADOR largo (mármol + zócalo + rodapié metálico) */
  const counter = this.mat('counter', {rx:2.4, ry:0.4});
  const cx0 = cx - 1.2;
  const counterTopMat = this.mat('floor_marble', {rx:2.0, ry:0.3, color:0xcfc9bd, env:0.5});
  const steel = new THREE.MeshStandardMaterial({color:0x9a9e9c, metalness:0.82, roughness:0.34, envMapIntensity:1.0});
  this.box(g, 1.0, 1.05, 9.5, cx0, 0.52, cz, counter);
  this.box(g, 1.18, 0.07, 9.7, cx0, 1.08, cz, counterTopMat);
  this.box(g, 1.04, 0.09, 9.54, cx0, 0.045, cz, steel);              // rodapié
  this.box(g, 0.60, 0.05, 0.86, cx0+0.12, 1.14, cz-2, steel);        // bandeja
  // caja registradora de verdad
  this.box(g, 0.34, 0.22, 0.30, cx0+0.05, 1.26, cz+1.4,
    new THREE.MeshStandardMaterial({color:0x22242a, metalness:0.4, roughness:0.4, envMapIntensity:0.7}));
  this.box(g, 0.26, 0.11, 0.03, cx0+0.05, 1.31, cz+1.25,
    new THREE.MeshStandardMaterial({color:0x113322, emissive:0x2fae62, emissiveIntensity:1.8, roughness:0.4}));

  // menús luminosos (emisivos suaves, no planos)
  const menu = this.mat('sign_1', {rx:1, ry:1});
  this.plane(g, 3.2, 1.05, cx+2.6, 2.25, r.z-0.24, menu, 0);
  this.plane(g, 3.2, 1.05, cx-3.4, 2.25, r.z-0.24, menu, 0);

  /* nevera de cristal con estantes y botellas */
  const fglass = new THREE.MeshStandardMaterial({color:0xbcd6de, metalness:0.05, roughness:0.06,
                   transparent:true, opacity:0.30, envMapIntensity:2.0});
  const fbody  = new THREE.MeshStandardMaterial({color:0x3a3e40, metalness:0.55, roughness:0.42, envMapIntensity:0.7});
  const fx = r.x+1.0, fzp = r.z-14.6;
  this.box(g, 0.8, 2.1, 1.4, fx, 1.05, fzp, fbody);
  this.box(g, 0.03, 1.86, 1.24, fx+0.41, 1.10, fzp, fglass);
  for(let sh=0; sh<4; sh++){
    this.box(g, 0.66, 0.012, 1.2, fx, 0.28+sh*0.44, fzp, steel);
    for(let bi=0; bi<3; bi++){
      this.addShape(g, new THREE.CylinderGeometry(0.045,0.045,0.22,10),
        new THREE.MeshStandardMaterial({color:[0x9c3b2e,0xcfc07a,0x3f6f9c][(sh+bi)%3],
          metalness:0.15, roughness:0.25, envMapIntensity:0.9}),
        fx-0.2+bi*0.2, 0.40+sh*0.44, fzp+(bi%2?0.25:-0.22));
    }
  }

  /* MESAS y SILLAS con materiales reales */
  const tableTop = new THREE.MeshStandardMaterial({color:0xd9d2c2, roughness:0.35, metalness:0.05, envMapIntensity:0.8});
  const legMat   = new THREE.MeshStandardMaterial({color:0x6f6a60, metalness:0.7, roughness:0.38, envMapIntensity:0.9});
  const chairM   = new THREE.MeshStandardMaterial({color:0x8f4a44, roughness:0.62, metalness:0.04, envMapIntensity:0.4});
  const spots = [[r.x+4.6,r.z-5.5],[r.x+8.4,r.z-8.2],[r.x+5.2,r.z-12.6],[r.x+8.8,r.z-15.4],[r.x+3.4,r.z-18.6]];
  for(const [tx,tz] of spots){
    this.addShape(g, new THREE.CylinderGeometry(0.62,0.62,0.05,22), tableTop, tx, 0.74, tz);
    this.addShape(g, new THREE.CylinderGeometry(0.035,0.035,0.72,10), legMat, tx, 0.37, tz);
    this.addShape(g, new THREE.CylinderGeometry(0.26,0.30,0.04,18), legMat, tx, 0.03, tz);
    for(const sd of [-1,1]){
      // asiento + respaldo + patas
      this.box(g, 0.42, 0.05, 0.42, tx+sd*0.92, 0.45, tz, chairM);
      this.box(g, 0.42, 0.46, 0.05, tx+sd*1.10, 0.70, tz, chairM);
      for(const [ox,oz] of [[-0.17,-0.17],[0.17,-0.17],[-0.17,0.17],[0.17,0.17]]){
        this.box(g, 0.03, 0.45, 0.03, tx+sd*0.92+ox, 0.225, tz+oz, legMat);
      }
    }
  }

  /* cuadro grande en la pared ESTE */
  const img = this.images['full_00'];
  if(img){
    const t = new THREE.Texture(img); t.needsUpdate = true;
    const m = new THREE.MeshLambertMaterial({ map:t, emissive:0x0e0e0c });
    m.color.setHex(0x8f887c);
    this.plane(g, 4.4, 4.4*img.height/img.width, r.x+r.w-0.22, 2.25, cz, m, -Math.PI/2);
  }
};

/* C — galería del centro comercial (OIP-5) con el globo de nieve */
World.prototype.decorC = function(g, r){
  const cx = r.x + r.w/2, cz = r.z - r.d/2;
  // pasillo rojo de damero bajo los pies (como la foto)
  const runner = this.mat('floor_00', {rx:3, ry:10, color:0xd8b2a8});
  this.box(g, 4.4, 0.03, r.d-2, cx, 0.02, cz, runner);
  // columnas con base de madera (4 columnas, 2 filas)
  const wood = this.mat('wood', {rx:1, ry:1});
  const white = new THREE.MeshStandardMaterial({ color:0xe4dfd6, roughness:0.42, metalness:0.0, envMapIntensity:0.55 });
  for(const x of [cx-8.4, cx+8.4, cx-4.6, cx+4.6]){
    for(const zz of [cz-3.9, cz+3.9]){
      this.box(g, 0.9, 0.7, 0.9, x, 0.35, zz, wood);
      this.box(g, 0.55, r.h-0.7, 0.55, x, 0.7+(r.h-0.7)/2, zz, white);
    }
  }
  // escaparates: vidrieras a ambos lados de la galería
  const glass = this.mat('shopglass', {rx:1, ry:1, env:1.0, rough:0.08, metal:0.1});
  const back  = this.mat('shopback', {rx:1, ry:1, onceV:true});
  for(const zz of [cz-5.2, cz+5.2]){
    for(const xx of [r.x+0.18, r.x+r.w-0.18]){
      this.box(g, 0.22, r.h-0.8, 6.4, xx, 0.5+(r.h-0.8)/2, zz, glass);
    }
  }
  // pared trasera de tienda a ambos lados (decorado)
  this.box(g, 6.4, r.h-0.8, 0.2, r.x+1.0, 0.5+(r.h-0.8)/2, r.z-0.45, back);
  this.box(g, 6.4, r.h-0.8, 0.2, r.x+r.w-1.0, 0.5+(r.h-0.8)/2, r.z-0.45, back);
  // carril de luz en el techo
  this.box(g, r.w-4, 0.5, 0.25, cx, r.h-0.25, r.z-0.35, white);
  // EL GLOBO DE NIEVE (objeto central de la foto) — materiales reales
  const stone  = this.mat('floor_marble', {rx:0.35, ry:0.35, color:0xcfc8bd, env:0.5});
  const lacquer= new THREE.MeshStandardMaterial({color:0x8c1f22, metalness:0.25, roughness:0.18, envMapIntensity:1.2});
  const glassG = new THREE.MeshStandardMaterial({color:0xeaf6f8, metalness:0.0, roughness:0.03,
                   transparent:true, opacity:0.22, envMapIntensity:2.2, side:THREE.DoubleSide});
  const snowM  = new THREE.MeshStandardMaterial({color:0xf2f5f2, roughness:0.9, metalness:0.0, envMapIntensity:0.3});
  const houseM = new THREE.MeshStandardMaterial({color:0xd8cfc0, roughness:0.6, metalness:0.0, envMapIntensity:0.3});
  const roofM  = new THREE.MeshStandardMaterial({color:0x7a2f28, roughness:0.5, metalness:0.05, envMapIntensity:0.4});
  const pineM  = new THREE.MeshStandardMaterial({color:0x2f5a37, roughness:0.85, metalness:0.0, envMapIntensity:0.2});
  const brassM = new THREE.MeshStandardMaterial({color:0xc9a86a, metalness:0.9, roughness:0.28, envMapIntensity:1.2});
  const GX = cx, GZ = cz + 1.2;

  // pedestal de piedra
  this.box(g, 1.55, 0.10, 1.55, GX, 0.05, GZ, stone);
  this.box(g, 1.40, 0.72, 1.40, GX, 0.46, GZ, stone);
  this.box(g, 1.52, 0.07, 1.52, GX, 0.855, GZ, stone);
  // base lacada escalonada
  this.addShape(g, new THREE.CylinderGeometry(0.60, 0.66, 0.10, 32), lacquer, GX, 0.94, GZ);
  this.addShape(g, new THREE.CylinderGeometry(0.55, 0.60, 0.34, 32), lacquer, GX, 1.16, GZ);
  this.addShape(g, new THREE.CylinderGeometry(0.585, 0.555, 0.05, 32), lacquer, GX, 1.355, GZ);
  // nieve interior (casquete)
  this.addShape(g, new THREE.SphereGeometry(0.545, 28, 10, 0, Math.PI*2, Math.PI*0.52, Math.PI*0.48),
                snowM, GX, 1.90, GZ);
  // casita y árboles dentro
  this.box(g, 0.20, 0.16, 0.17, GX-0.05, 1.47, GZ-0.02, houseM);
  const roof = this.addShape(g, new THREE.ConeGeometry(0.17, 0.13, 4), roofM, GX-0.05, 1.60, GZ-0.02, 0, Math.PI/4);
  this.addShape(g, new THREE.ConeGeometry(0.07, 0.20, 7), pineM, GX+0.16, 1.50, GZ+0.06);
  this.addShape(g, new THREE.ConeGeometry(0.06, 0.17, 7), pineM, GX+0.10, 1.49, GZ-0.14);
  // cúpula de cristal
  this.addShape(g, new THREE.SphereGeometry(0.60, 40, 28), glassG, GX, 1.98, GZ);
  // copete y aro de latón
  this.addShape(g, new THREE.CylinderGeometry(0.085, 0.105, 0.07, 20), brassM, GX, 2.60, GZ);
  this.addShape(g, new THREE.TorusGeometry(0.60, 0.022, 8, 40), brassM, GX, 1.383, GZ, Math.PI/2);
  // nieve flotante
  for(let i=0;i<26;i++){
    const a = Math.random()*Math.PI*2, rr = Math.random()*0.5, hh = 1.5 + Math.random()*0.95;
    this.addShape(g, new THREE.SphereGeometry(0.012 + Math.random()*0.008, 5, 4), snowM,
      GX + Math.cos(a)*rr, hh, GZ + Math.sin(a)*rr);
  }
  // luz interior
  const globeL = new THREE.PointLight(0xfff0dc, 0.45, 3.2, 1.8);
  globeL.position.set(GX, 1.75, GZ); g.add(globeL);

  // letrero de la tienda iluminado
  const sign = this.mat('sign_2', {rx:1, ry:1});
  this.plane(g, 3.4, 2.15, cx-8, r.h-1.4, r.z-0.3, sign, 0);
};

/* D — pasillo rosa curvo con pared acanalada (OIP-8) */
World.prototype.decorD = function(g, r){
  const cx = r.x + r.w/2, cz = r.z - r.d/2;
  // pared acanalada blanca: la pared oeste de la foto
  const rib = this.mat('ribbed', {rx:2.5, ry:1.2, mirror:true});
  this.box(g, 0.1, r.h-0.05, r.d, r.x+0.2, (r.h-0.05)/2, cz, rib);
  // cuadros alineados en la otra pared
  const poster = this.mat('poster', {rx:1, ry:1, color:0xcfd4d8});
  const frame = new THREE.MeshBasicMaterial({ color:0x1c2220 });
  for(let i=0;i<4;i++){
    const z = r.z - 2.4 - i*3.4;
    this.box(g, 0.06, 1.15, 0.85, r.x+r.w-0.2, 1.85, z, frame);
    this.plane(g, 0.7, 0.98, r.x+r.w-0.24, 1.85, z, poster, -Math.PI/2);
  }
  // focos de techo (pista de galería)
  const spot = new THREE.MeshBasicMaterial({ color:0xffe9dc });
  for(let i=0;i<4;i++){
    const z = r.z - 2 - i*4;
    this.box(g, 0.5, 0.1, 0.16, cx-0.2, r.h-0.08, z, spot);
  }
  // curva falsa: columna redonda en la esquina
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, r.h, 18), new THREE.MeshBasicMaterial({ color:0xd8ccc4 }));
  col.position.set(r.x+0.75, r.h/2, r.z-1.1); g.add(col);
  // imagen de la foto como cuadro grande cerca de la entrada
  const img = this.images['full_04'];
  if(img){
    const t = new THREE.Texture(img); t.needsUpdate = true;
    const m = new THREE.MeshBasicMaterial({ map:t }); m.color.setHex(0xb8aeb2);
    this.plane(g, 2.6, 2.6*img.height/img.width, r.x+r.w-0.22, 1.8, r.z-13.2, m, -Math.PI/2);
  }
};

/* E — sala de la máquina expendedora (OIP-3 derecha) */
World.prototype.decorE = function(g, r){
  const cx = r.x + r.w/2;
  const cz = r.z - r.d/2;
  const backZ = r.z - r.d + 0.42;

  /* ---- máquina expendedora 3D (cuerpo, cristal, botonera, patas) ---- */
  const bodyMat  = new THREE.MeshStandardMaterial({color:0x23262b, metalness:0.35, roughness:0.42, envMapIntensity:0.7});
  const doorMat  = new THREE.MeshStandardMaterial({color:0x141619, metalness:0.4, roughness:0.35, envMapIntensity:0.6});
  const glassMat = new THREE.MeshStandardMaterial({color:0xcfe6ea, metalness:0.05, roughness:0.05,
                     transparent:true, opacity:0.28, envMapIntensity:2.0});
  const panelMat = new THREE.MeshStandardMaterial({color:0xe8e4dc, metalness:0.15, roughness:0.5, envMapIntensity:0.5});
  const steelMat = new THREE.MeshStandardMaterial({color:0xa8acb0, metalness:0.85, roughness:0.35, envMapIntensity:1.0});
  const ledMat   = new THREE.MeshStandardMaterial({color:0x0a2a40, emissive:0x2f9fd8, emissiveIntensity:2.6, roughness:0.4});

  const MW = 1.05, MH = 1.95, MD = 0.78;
  // patas regulables
  for(const [px,pz] of [[-0.42,-0.28],[0.42,-0.28],[-0.42,0.28],[0.42,0.28]]){
    this.addShape(g, new THREE.CylinderGeometry(0.025,0.025,0.07,8), steelMat, cx+px, 0.035, backZ+pz);
  }
  // cuerpo
  this.box(g, MW, MH, MD, cx, 0.07 + MH/2, backZ, bodyMat);
  // marco frontal en relieve
  this.box(g, MW+0.03, MH+0.03, 0.03, cx, 0.07 + MH/2, backZ+MD/2+0.005, doorMat);
  // ventanal de cristal (productos dentro)
  this.box(g, MW-0.30, MH-0.55, 0.02, cx-0.10, 0.07+MH/2+0.18, backZ+MD/2+0.025, glassMat);
  // estantes + latas de colores dentro
  const canCols = [0xd84a3a, 0x3a7ad8, 0xe0b23a, 0x3aa86a, 0xd87a3a, 0x8a4ad8];
  for(let sh=0; sh<4; sh++){
    const sy = 0.52 + sh*0.40;
    this.box(g, MW-0.34, 0.012, 0.03, cx-0.10, sy, backZ+MD/2+0.045, steelMat);
    for(let ci=0; ci<4; ci++){
      const cm = new THREE.MeshStandardMaterial({color:canCols[(sh*4+ci)%6], metalness:0.5, roughness:0.35, envMapIntensity:0.6});
      this.addShape(g, new THREE.CylinderGeometry(0.038,0.038,0.115,10), cm,
        cx-0.44+ci*0.20, sy+0.065, backZ+MD/2+0.055);
    }
  }
  // botonera y monetario
  this.box(g, 0.19, 0.62, 0.03, cx+0.40, 1.32, backZ+MD/2+0.025, panelMat);
  for(let bi=0; bi<3; bi++){
    for(let bj=0; bj<4; bj++){
      this.box(g, 0.028, 0.028, 0.012, cx+0.335+bj*0.045, 1.52-(bi)*0.075, backZ+MD/2+0.045, ledMat);
    }
  }
  this.box(g, 0.16, 0.035, 0.012, cx+0.40, 1.02, backZ+MD/2+0.045, steelMat);  // ranura monedas
  this.box(g, 0.30, 0.20, 0.03, cx+0.28, 0.33, backZ+MD/2+0.02, doorMat);        // bandeja
  // luminaria LED superior del expositor
  this.box(g, MW-0.36, 0.02, 0.06, cx-0.10, 0.07+MH-0.10, backZ+MD/2+0.05, ledMat);
  // halo azul de la máquina
  const halo = new THREE.MeshBasicMaterial({ color:0x1a2c50 });
  this.neonMat = halo; this.neonHex = new THREE.Color(0x1a2c50);
  this.box(g, 2.0, 2.6, 0.04, cx, 1.35, backZ-0.40, halo);
  // cartel en la pared derecha
  const sign = this.mat('sign_0', {rx:1, ry:1});
  this.plane(g, 2.0, 1.3, r.x+r.w-0.2, 2.0, cz, sign, -Math.PI/2);
};

/* F — piscina con tobogán, seta y rana (OIP-3 izquierda) */
World.prototype.decorF = function(g, r){
  const cx = r.x + r.w/2, cz = r.z - r.d/2;

  const kerb = this.mat('tile_cyan', {rx:2, ry:20, color:0xa8e0d8});
  this.box(g, r.w, 0.22, 0.6, cx, 0.11, r.z-0.45, kerb);
  this.box(g, r.w, 0.22, 0.6, cx, 0.11, r.z-r.d+0.45, kerb);
  this.box(g, 0.6, 0.22, r.d, r.x+0.45, 0.11, cz, kerb);
  this.box(g, 0.6, 0.22, r.d, r.x+r.w-0.45, 0.11, cz, kerb);

  // SETA gigante — materiales PBR con sombreado real
  const stemMat = new THREE.MeshStandardMaterial({color:0x9fb8a0, roughness:0.72, metalness:0.04, envMapIntensity:0.5});
  const capMat  = new THREE.MeshStandardMaterial({color:0x9c4436, roughness:0.46, metalness:0.06, envMapIntensity:0.7});
  const gillMat = new THREE.MeshStandardMaterial({color:0xc9b9a4, roughness:0.85, metalness:0.0, envMapIntensity:0.35,
                   side:THREE.DoubleSide});
  const spotMat = new THREE.MeshStandardMaterial({color:0xe6dccb, roughness:0.62, metalness:0.0, envMapIntensity:0.4});
  const mx = cx-4.2, mz = cz-4.5;
  // pie con acanaladuras
  this.addShape(g, new THREE.CylinderGeometry(0.58, 0.97, 3.0, 22), stemMat, mx, 1.5, mz);
  for(let i=0;i<10;i++){
    const a = i/10*Math.PI*2;
    this.addShape(g, new THREE.CylinderGeometry(0.045, 0.06, 2.7, 6), stemMat,
      mx+Math.cos(a)*0.80, 1.32, mz+Math.sin(a)*0.80);
  }
  // base del pie
  this.addShape(g, new THREE.CylinderGeometry(1.05, 1.12, 0.14, 22), stemMat, mx, 0.07, mz);
  /* sombrero: semiesfera apoyada sobre el tallo (radio 1.85 -> tope 4.87 m, sala 5.0) */
  const CAPY = 3.02, CAPR = 1.85;
  this.addShape(g, new THREE.SphereGeometry(CAPR, 34, 16, 0, Math.PI*2, 0, Math.PI/2),
                capMat, mx, CAPY, mz);
  // borde enrollado del sombrero
  this.addShape(g, new THREE.TorusGeometry(CAPR-0.06, 0.19, 12, 40), capMat, mx, CAPY, mz, Math.PI/2);
  // láminas bajo el sombrero
  this.addShape(g, new THREE.CylinderGeometry(0.58, CAPR-0.12, 0.30, 34, 1, true), gillMat, mx, CAPY-0.13, mz);
  // motas sobre la cúpula
  for(let i=0;i<12;i++){
    const a = i/12*Math.PI*2 + 0.3, t = 0.22 + (i%3)*0.22;
    const rr = Math.sin(t)*CAPR*0.97, hy = CAPY + Math.cos(t)*CAPR*0.97;
    this.addShape(g, new THREE.SphereGeometry(0.14 + (i%2)*0.05, 10, 8), spotMat,
      mx+Math.cos(a)*rr, hy, mz+Math.sin(a)*rr);
  }

  // LA RANA verde (como en la foto)
  const green = new THREE.MeshStandardMaterial({ color:0x46a04c, roughness:0.48, metalness:0.03, envMapIntensity:0.6 });
  const belly = new THREE.MeshStandardMaterial({ color:0xb8cf7a, roughness:0.55, metalness:0.02, envMapIntensity:0.5 });
  const fx = cx+3.6, fz = cz+6.5;
  this.addShape(g, new THREE.SphereGeometry(1.05, 22, 16), green, fx, 1.0, fz, 0, 0, 0, [1.15, 0.9, 1]);
  this.addShape(g, new THREE.SphereGeometry(0.72, 18, 12), belly, fx, 0.86, fz+0.34);
  const eyeW = new THREE.MeshStandardMaterial({ color:0xf2f2ee, roughness:0.28, envMapIntensity:0.8 });
  const eyeB = new THREE.MeshStandardMaterial({ color:0x0a0a0a, roughness:0.15, envMapIntensity:1.0 });
  const mouth = new THREE.MeshStandardMaterial({ color:0x7a2b2b, roughness:0.5 });
  for(const sd of [-1,1]){
    this.addShape(g, new THREE.SphereGeometry(0.30, 14, 10), eyeW, fx+sd*0.42, 1.85, fz+0.70);
    this.addShape(g, new THREE.SphereGeometry(0.13, 10, 8), eyeB, fx+sd*0.42, 1.88, fz+0.95);
  }
  const mo = this.addShape(g, new THREE.BoxGeometry(1.0, 0.26, 0.18), mouth, fx, 1.30, fz+0.96, 0.25);
  // patas
  for(const sd of [-1,1]){
    this.addShape(g, new THREE.SphereGeometry(0.30, 12, 8), green, fx+sd*0.78, 0.28, fz+0.55, 0, 0, 0, [1, 0.6, 1.3]);
  }

  // TOBOGÁN: tubo verde en espiral aproximado
  const slide = new THREE.MeshStandardMaterial({ color:0x2f8a4e, roughness:0.3, metalness:0.12,
                  envMapIntensity:0.9, side:THREE.DoubleSide });
  const segs = [
    {x:r.x+3.2, y:3.6, z:r.z-4.2, rx:0.35, rz:0.2, w:2.6},
    {x:r.x+2.6, y:2.9, z:r.z-6.0, rx:0.15, rz:-0.15, w:2.4},
    {x:r.x+3.4, y:2.3, z:r.z-8.2, rx:-0.1, rz:0.12, w:2.2},
  ];
  for(const s of segs){
    this.addShape(g, new THREE.CylinderGeometry(0.72,0.72,s.w,18,1,true), slide,
      s.x, s.y, s.z, Math.PI/2+s.rx, 0, s.rz);
  }
  // soporte del tobogán
  this.addShape(g, new THREE.CylinderGeometry(0.12,0.12,3.6,12),
    new THREE.MeshStandardMaterial({ color:0xbfc8c4, metalness:0.7, roughness:0.35, envMapIntensity:0.9 }),
    r.x+3.2, 1.8, r.z-3.2);

  // mural de la rana en la pared (foto real recortada)
  const mural = this.mat('frogmural', {rx:1, ry:1, color:0xd8d8d0});
  this.plane(g, 3.4, 3.4, r.x+0.18, 2.4, cz-3, mural, Math.PI/2);
  // rejilla de la piscina + azulejos altos ya están en paredes
  const rail = new THREE.MeshBasicMaterial({ color:0xd8dcd8 });
  this.box(g, 3, 0.06, 0.06, cx+3, 0.9, r.z-2.2, rail);
  this.box(g, 0.06, 0.85, 0.06, cx+1.55, 0.45, r.z-2.2, rail);
  this.box(g, 0.06, 0.85, 0.06, cx+4.45, 0.45, r.z-2.2, rail);
};

/* G — patio de ventanas (OIP-7) */
World.prototype.decorG = function(g, r){
  const cx = r.x + r.w/2, cz = r.z - r.d/2;

  /* --- ventanales a ambos lados: la parte baja de la pared es cristal --- */
  const glass = new THREE.MeshStandardMaterial({ color:0xdfeae8, roughness:0.04, metalness:0.1,
    envMapIntensity:1.5, transparent:true, opacity:0.16, side:THREE.DoubleSide });
  const mull  = new THREE.MeshStandardMaterial({ color:0xd8d4c8, roughness:0.45, metalness:0.05, envMapIntensity:0.5 });
  const sillY = 0.12, headY = 3.0;
  for(const side of [-1, 1]){
    const xw = side < 0 ? r.x+0.34 : r.x+r.w-0.34;
    // cristal continuo
    this.box(g, 0.06, headY - sillY, r.d-1.6, xw, (sillY+headY)/2, cz, glass);
    // montantes verticales + travesaño
    for(let i=0;i<=6;i++){
      const zz = cz - (r.d-1.6)/2 + i*(r.d-1.6)/6;
      this.box(g, 0.13, headY-sillY, 0.13, xw, (sillY+headY)/2, zz, mull);
    }
    this.box(g, 0.12, 0.1, r.d-1.6, xw, 1.05, cz, mull);   // travesaño
    this.box(g, 0.2, 0.12, r.d-1.6, xw, headY, cz, mull);  // dintel
    this.box(g, 0.2, 0.12, r.d-1.6, xw, sillY, cz, mull);  // alféizar
  }

  /* --- jardín interior: setos haciendo de parterre (no un bloque en medio) --- */
  const hedge = new THREE.MeshStandardMaterial({ color:0x2f5c33, roughness:0.85, metalness:0, envMapIntensity:0.3 });
  const hedgeD= new THREE.MeshStandardMaterial({ color:0x24492a, roughness:0.9, metalness:0, envMapIntensity:0.25 });
  const soil  = this.mat('tex_grass', {rx:1.2, ry:1.2, color:0x8a9a72});
  for(const side of [-1, 1]){
    const bx = side < 0 ? cx - 4.6 : cx + 4.6;
    this.box(g, 2.4, 0.12, r.d-3.2, bx, 0.06, cz, soil);           // parterre
    for(let i=0;i<7;i++){
      const zz = cz - (r.d-3.2)/2 + i*(r.d-3.2)/6 + Math.sin(i*3.1)*0.2;
      const hh = 0.95 + Math.sin(i*2.3)*0.12;
      const b = new THREE.Mesh(new THREE.SphereGeometry(hh*0.55, 10, 8), (i%2)?hedge:hedgeD);
      b.position.set(bx + Math.sin(i*4.7)*0.35, hh*0.55, zz);
      b.scale.set(1.5, 1.0, 1.25);
      g.add(b);
    }
  }
  // camino central de piedra
  const path = this.mat('floor_pavers', {rx:0.7, ry:r.d/3.6, color:0xd6d0c2});
  this.box(g, 2.6, 0.05, r.d-2, cx, 0.025, cz, path);

  /* --- árbol en macetón, al fondo --- */
  const pot = this.mat('floor_pavers', {rx:0.5, ry:0.4, color:0x8f8574});
  this.box(g, 1.1, 0.55, 1.1, cx+3.4, 0.27, cz-4.8, pot);
  const trunk = new THREE.MeshStandardMaterial({ color:0x4d3d2c, roughness:0.9, metalness:0, envMapIntensity:0.2 });
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 2.6, 8), trunk);
  tr.position.set(cx+3.4, 1.8, cz-4.8); g.add(tr);
  for(let i=0;i<3;i++){
    const can = new THREE.Mesh(new THREE.SphereGeometry(0.95-i*0.16, 12, 9), (i%2)?hedgeD:hedge);
    can.position.set(cx+3.4+(Math.random()-0.5)*0.6, 3.1+i*0.4, cz-4.8+(Math.random()-0.5)*0.6);
    can.scale.set(1.3, 0.9, 1.25);
    g.add(can);
  }

  /* --- luz de jardín: puntual cálida escondida en el parterre --- */
  const gl = new THREE.PointLight(0xd9e8c8, 0.55, 14, 1.6);
  gl.position.set(cx, 1.6, cz + 2);
  g.add(gl);
};

/* H — pasillo brutalista con ventanas (OIP-6) */
World.prototype.decorH = function(g, r){
  /* vigas de hormigón bajo el techo + focos colgados */
  const beamM = new THREE.MeshStandardMaterial({color:0x8f8c84, roughness:0.82, metalness:0.03, envMapIntensity:0.3});
  for(let i=0;i<5;i++){
    const zz = r.z-2.6 - i*5.2;
    this.box(g, r.w, 0.34, 0.30, r.x+r.w/2, r.h-0.19, zz, beamM);
    this.addShape(g, new THREE.CylinderGeometry(0.09,0.09,0.30,10),
      new THREE.MeshStandardMaterial({color:0x2a2c2e, metalness:0.6, roughness:0.4, envMapIntensity:0.6}),
      r.x+r.w/2, r.h-0.52, zz);
  }

  const cx = r.x + r.w/2, cz = r.z - r.d/2;
  const conc = this.mat('floor_03', {rx:3, ry:3, color:0x8f7f5e});
  // huecos de ventana (doble altura) en la pared este
  const winMat = new THREE.MeshStandardMaterial({ color:0x9fb6b8, roughness:0.06, metalness:0.2,
    envMapIntensity:1.6, emissive:0x2c3a3c, emissiveIntensity:0.55 });
  const frame = new THREE.MeshStandardMaterial({ color:0x4a463e, roughness:0.6, metalness:0.1, envMapIntensity:0.4 });
  for(const xw of [r.x+r.w-0.28, r.x+0.28]){
    for(let i=0;i<4;i++){
      const z = r.z - 3.0 - i*5.4;
      // ventana alta
      this.box(g, 0.1, 1.45, 2.0, xw, 4.0, z, winMat);
      this.box(g, 0.16, 1.6, 2.15, xw + (xw < 0 ? 0.04 : -0.04), 4.0, z, frame);
      // ventana baja
      this.box(g, 0.1, 1.15, 1.6, xw, 1.5, z+2.4, winMat);
      this.box(g, 0.16, 1.3, 1.75, xw + (xw < 0 ? 0.04 : -0.04), 1.5, z+2.4, frame);
    }
  }
  /* pilares brutalistas: hormigón visto con juntas de encofrado y agujeros de tirante */
  const pillarMat = this.mat('wall_conc', {rx:0.34, ry:6.0, color:0x9a958a, env:0.3});
  const jointMat  = new THREE.MeshStandardMaterial({color:0x6e6a62, roughness:0.9, metalness:0.02, envMapIntensity:0.2});
  const px = r.x+1.1;
  for(let i=0;i<4;i++){
    const z = r.z - 2.5 - i*6;
    this.box(g, 0.9, r.h, 0.9, px, r.h/2, z, pillarMat);
    // junta horizontal cada 0.9 m (encofrado)
    for(let j=1;j<6;j++){
      this.box(g, 0.94, 0.02, 0.94, px, j*0.9, z, jointMat);
    }
    // agujeros de tirante en las caras
    for(let j=0;j<3;j++){
      const hy = 1.15 + j*1.6;
      this.addShape(g, new THREE.CylinderGeometry(0.028,0.028,0.06,10),
        new THREE.MeshStandardMaterial({color:0x4a4842, roughness:0.85}),
        px+0.46, hy, z, 0, 0, Math.PI/2);
      this.addShape(g, new THREE.CylinderGeometry(0.028,0.028,0.06,10),
        new THREE.MeshStandardMaterial({color:0x4a4842, roughness:0.85}),
        px, hy, z+0.46, Math.PI/2);
    }
    // capitel: leve ensanche
    this.box(g, 1.02, 0.14, 1.02, px, r.h-0.07, z, jointMat);
  }
  // la foto del pasillo brutalista en la pared OESTE
  const img = this.images['full_06'];
  if(img){
    const t = new THREE.Texture(img); t.needsUpdate = true;
    const m = new THREE.MeshLambertMaterial({ map:t, emissive:0x0e0c08 }); m.color.setHex(0x8a7d62);
    this.plane(g, 4.2, 4.2*img.height/img.width, r.x+0.22, 3.3, cz, m, Math.PI/2);
  }
};

/* I — callejón de Hong Kong (OIP.jpg) */
World.prototype.decorI = function(g, r){
  /* lucernario sucio del callejón: hueco con rejilla y cielo brumoso */
  const skyM = new THREE.MeshStandardMaterial({color:0x9aa8ac, roughness:0.95, metalness:0.0,
                 emissive:0x3a464a, emissiveIntensity:0.55, envMapIntensity:0.2});
  const frameM = new THREE.MeshStandardMaterial({color:0x3a3d3c, metalness:0.55, roughness:0.45, envMapIntensity:0.5});
  for(let i=0;i<4;i++){
    const zz = r.z-4.6 - i*9.2;
    this.box(g, r.w-3.4, 0.06, 6.4, r.x+r.w/2, r.h-0.10, zz, skyM);
    // marco
    this.box(g, r.w-3.4, 0.22, 0.22, r.x+r.w/2, r.h-0.16, zz-3.2, frameM);
    this.box(g, r.w-3.4, 0.22, 0.22, r.x+r.w/2, r.h-0.16, zz+3.2, frameM);
    // barrotes
    for(let b=0;b<5;b++){
      this.box(g, 0.06, 0.10, 6.4, r.x+2.4+b*(r.w-4.8)/4, r.h-0.22, zz, frameM);
    }
  }

  const cx = r.x + r.w/2, cz = r.z - r.d/2;
  // fachadas a ambos lados a toda altura
  const fa = this.mat('facade_a', {rx:4, ry:3});
  const fb = this.mat('facade_b', {rx:4, ry:3});
  this.box(g, 0.2, r.h, r.d, r.x+0.25, r.h/2, cz, fa);
  this.box(g, 0.2, r.h, r.d, r.x+r.w-0.25, r.h/2, cz, fb);
  // bajos con persianas metálicas
  const shut = this.mat('shutter', {rx:2, ry:1, mirror:true, color:0x6d7170});
  for(let i=0;i<5;i++){
    const z = r.z - 3.5 - i*7;
    this.box(g, 0.3, 2.5, 5.4, r.x+0.5, 1.25, z, shut);
    this.box(g, 0.3, 2.5, 5.4, r.x+r.w-0.5, 1.25, z, shut);
  }
  // rótulos perpendiculares que cuelgan (como en HK)
  const s0 = this.mat('sign_0', {rx:1, ry:1});
  const s1 = this.mat('sign_1', {rx:1, ry:1});
  const s2 = this.mat('sign_2', {rx:1, ry:1});
  const signs = [s0,s1,s2,s0,s1];
  for(let i=0;i<5;i++){
    const z = r.z - 6.5 - i*6.4;
    const side = i%2===0 ? 1 : -1;
    const x = side>0 ? r.x+r.w-1.2 : r.x+1.2;
    const mat = signs[i];
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 2.3), mat);
    sign.position.set(x, 3.6 + (i%3)*0.9, z);
    sign.rotation.y = side>0 ? -0.12 : 0.12;
    g.add(sign);
    this.box(g, 0.5, 0.07, 0.07, side>0 ? x-0.2 : x+0.2, 3.6+(i%3)*0.9+0.55, z, new THREE.MeshBasicMaterial({ color:0x141616 }));
  }
  // valla verde a un lado (de la foto)
  const fence = this.mat('hk_fence', {rx:1.4, ry:1});
  this.box(g, 0.12, 2.2, 6, r.x+0.62, 1.1, r.z-24, fence);
  // farolas colgantes
  const lamp = new THREE.MeshBasicMaterial({ color:0xffe6b8 });
  for(let i=0;i<4;i++){
    const z = r.z - 8 - i*9;
    this.box(g, 0.5, 0.16, 0.5, cx+(i%2? -3: 3), 4.6, z, lamp);
    this.box(g, 0.04, 2.5, 0.04, cx+(i%2? -3: 3), 6.0, z, new THREE.MeshBasicMaterial({ color:0x101212 }));
  }
  // asfalto: charcos con brillo
  const puddle = new THREE.MeshBasicMaterial({ color:0x1a2a2c });
  for(let i=0;i<6;i++){
    this.box(g, 1.2+Math.random()*2, 0.012, 0.9+Math.random()*1.8, cx+(Math.random()-0.5)*8, 0.01, r.z-6-i*5, puddle);
  }
  // la foto original, como cartelón al fondo del callejón
  const img = this.images['full_07'];
  if(img){
    const t = new THREE.Texture(img); t.needsUpdate = true;
    const m = new THREE.MeshBasicMaterial({ map:t }); m.color.setHex(0xb8c4bc);
    this.plane(g, 12, 12*img.height/img.width, cx, 4.6, r.z-r.d+0.3, m, 0);
  }
};


/* ============================================================ */
/*  SECTORES BACKROOMS: laberintos enormes con colision real     */
/* ============================================================ */
World.prototype.addCollider = function(x0,z0,x1,z1){
  const pad = 0.04;
  this.colliders.push({ x0:Math.min(x0,x1)-pad, z0:Math.min(z0,z1)-pad,
                        x1:Math.max(x0,x1)+pad, z1:Math.max(z0,z1)+pad });
};

World.prototype.buildSector = function(id, seed){
  const r = ROOMS[id]; if(!r) return;
  const rnd = mulberry32(seed);
  const cell = 6, cols = Math.round(r.w/cell), rows = Math.round(r.d/cell);
  const x0 = r.x, zT = r.z, h = r.h;
  const style = (id === 'N2')
    ? { wall:'wall_conc',  wallTint:0x8f979c, pilTint:0x767d80, emit:0xdfe9ea, lightI:0.45, gates:[[14,11]] }
    : { wall:'wall_beige', wallTint:0xd9c98f, pilTint:0xbfae7d, emit:0xfff2cf, lightI:0.65, gates:[[4,6],[16,14]] };
  this._sectorMeta[id] = { cell, cols, rows, x0, zT };

  /* laberinto perfecto: siempre hay camino de la entrada a la salida */
  const idx = (c,row)=>row*cols+c;
  const seen = new Uint8Array(cols*rows);
  const openE = new Array(cols*rows).fill(false);
  const openS = new Array(cols*rows).fill(false);
  const startC = cols>>1;
  const stack = [[startC,0]]; seen[idx(startC,0)] = 1;
  while(stack.length){
    const top = stack[stack.length-1]; const c = top[0], row = top[1];
    const nb = [];
    if(c>0 && !seen[idx(c-1,row)]) nb.push([c-1,row,'W']);
    if(c<cols-1 && !seen[idx(c+1,row)]) nb.push([c+1,row,'E']);
    if(row>0 && !seen[idx(c,row-1)]) nb.push([c,row-1,'N']);
    if(row<rows-1 && !seen[idx(c,row+1)]) nb.push([c,row+1,'S']);
    if(!nb.length){ stack.pop(); continue; }
    const nx = nb[Math.floor(rnd()*nb.length)];
    const nc = nx[0], nr = nx[1], dir = nx[2];
    if(dir==='E') openE[idx(c,row)] = true;
    if(dir==='W') openE[idx(nc,nr)] = true;
    if(dir==='S') openS[idx(c,row)] = true;
    if(dir==='N') openS[idx(nc,nr)] = true;
    seen[idx(nc,nr)] = 1; stack.push([nc,nr]);
  }

  const g = new THREE.Group();
  this.scene.add(g);
  const wallMat = this.mat(style.wall, {rx:1, ry:1, color:style.wallTint, env:0.22});
  const pilMat  = this.mat(style.wall, {rx:1, ry:1, color:style.pilTint,  env:0.15});
  this.beginBatch(g);
  const T = 0.35;
  const uvW = (len)=>[Math.max(0.2, len/3), Math.max(0.2, h/3)];

  /* paredes del laberinto (las del perimetro las pone buildRoom) */
  for(let row=0; row<rows; row++){
    for(let c=0; c<cols; c++){
      if(c < cols-1 && !openE[idx(c,row)]){
        const wx = x0+(c+1)*cell, wzc = zT-(row+0.5)*cell;
        this.box(g, T, h, cell+T, wx, h/2, wzc, wallMat, 0, uvW(cell));
        this.addCollider(wx-T/2, wzc-cell/2-T/2, wx+T/2, wzc+cell/2+T/2);
      }
      if(row < rows-1 && !openS[idx(c,row)]){
        const wz = zT-(row+1)*cell, wxc = x0+(c+0.5)*cell;
        this.box(g, cell+T, h, T, wxc, h/2, wz, wallMat, 0, uvW(cell));
        this.addCollider(wxc-cell/2-T/2, wz-T/2, wxc+cell/2+T/2, wz+T/2);
      }
    }
  }

  /* pilares en intersecciones */
  for(let i=1; i<cols; i++){
    for(let j=1; j<rows; j++){
      if(rnd() < 0.30){
        const px = x0+i*cell, pz = zT-j*cell;
        this.box(g, 0.85, h, 0.85, px, h/2, pz, pilMat, 0, [0.3,0.3]);
        this.addCollider(px-0.45, pz-0.45, px+0.45, pz+0.45);
      }
    }
  }

  /* fluorescentes de techo: casi todas encendidas, algunas muertas */
  const emitMat = new THREE.MeshBasicMaterial({ color: style.emit });
  const fixMat  = new THREE.MeshStandardMaterial({ color:0x55534c, roughness:0.5, metalness:0.6 });
  const deadMat = new THREE.MeshStandardMaterial({ color:0x2e2c28, roughness:0.7 });
  for(let row=0; row<rows; row++){
    for(let c=0; c<cols; c++){
      const cx = x0+(c+0.5)*cell, cz = zT-(row+0.5)*cell;
      const roll = rnd();
      const alongX = rnd() < 0.5;
      const fw = alongX ? 1.9 : 0.34, fd = alongX ? 0.34 : 1.9;
      const gw = alongX ? 1.75 : 0.2, gd = alongX ? 0.2 : 1.75;
      if(roll < 0.14){
        this.box(g, fw, 0.08, fd, cx, h-0.09, cz, deadMat);
      } else if(roll < 0.88){
        this.box(g, fw, 0.08, fd, cx, h-0.09, cz, fixMat);
        this.box(g, gw, 0.04, gd, cx, h-0.145, cz, emitMat);
      }
    }
  }

  /* trastos abandonados: sillas, cajas, armarios, cables */
  const entryC = cols>>1;
  const isGateCell = (c,row)=>style.gates.some(gc=>gc[0]===c && gc[1]===row);
  function randCell(){
    let c=0, row=0;
    for(let t=0; t<14; t++){
      c = Math.floor(rnd()*cols); row = Math.floor(rnd()*rows);
      if(row===0 && (c===entryC || c===entryC-1)) continue;
      if(row===rows-1 && (c===entryC || c===entryC-1)) continue;
      if(isGateCell(c,row)) continue;
      break;
    }
    return [c,row];
  }
  function cellCenter(c,row){
    return [x0+(c+0.5)*cell+(rnd()-0.5)*2.2, zT-(row+0.5)*cell+(rnd()-0.5)*2.2];
  }

  const chairMat = new THREE.MeshStandardMaterial({ color:0x4a4a52, roughness:0.6, metalness:0.3 });
  for(let i=0; i<26; i++){
    const cc = randCell(); const pt = cellCenter(cc[0],cc[1]);
    const cx = pt[0], cz = pt[1]; const a = rnd()*Math.PI*2;
    this.box(g, 0.48, 0.06, 0.46, cx, 0.44, cz, chairMat, a);
    this.box(g, 0.07, 0.42, 0.07, cx, 0.21, cz, chairMat, a);
    const bx = cx + Math.sin(a)*0.24, bz = cz + Math.cos(a)*0.24;
    this.box(g, 0.48, 0.52, 0.05, bx, 0.72, bz, chairMat, a);
  }

  const cardMat = new THREE.MeshStandardMaterial({ color:0x9a7d55, roughness:0.9 });
  for(let i=0; i<18; i++){
    const cc = randCell(); const pt = cellCenter(cc[0],cc[1]);
    const cx = pt[0], cz = pt[1]; const a = rnd()*Math.PI*2;
    this.box(g, 0.62, 0.62, 0.62, cx, 0.31, cz, cardMat, a);
    if(rnd() < 0.5) this.box(g, 0.48, 0.48, 0.48, cx+0.05, 0.86, cz, cardMat, a+0.4);
    this.addCollider(cx-0.42, cz-0.42, cx+0.42, cz+0.42);
  }

  const cabMat = new THREE.MeshStandardMaterial({ color:0x6a6f72, roughness:0.45, metalness:0.7, envMapIntensity:0.6 });
  for(let i=0; i<11; i++){
    const cc = randCell(); const pt = cellCenter(cc[0],cc[1]);
    const cx = pt[0], cz = pt[1];
    if(rnd() < 0.5){
      this.box(g, 0.55, 1.9, 2.3, cx, 0.95, cz, cabMat);
      this.addCollider(cx-0.32, cz-1.18, cx+0.32, cz+1.18);
    } else {
      this.box(g, 2.3, 1.9, 0.55, cx, 0.95, cz, cabMat);
      this.addCollider(cx-1.18, cz-0.32, cx+1.18, cz+0.32);
    }
  }

  const cableMat = new THREE.MeshStandardMaterial({ color:0x1e1c1a, roughness:0.8 });
  const cableAnchos = [0, Math.PI/4, Math.PI/2, 3*Math.PI/4];
  for(let i=0; i<36; i++){
    const cc = randCell();
    const cx = x0+(cc[0]+0.5)*cell+(rnd()-0.5)*3;
    const cz = zT-(cc[1]+0.5)*cell+(rnd()-0.5)*3;
    this.box(g, 2+rnd()*3, 0.025, 0.09, cx, 0.02, cz, cableMat, cableAnchos[Math.floor(rnd()*4)]);
  }

  this.commitBatch(g);

  /* polvo flotando en la luz */
  const N = 500;
  const pos = new Float32Array(N*3);
  for(let i=0; i<N; i++){
    pos[i*3]   = x0 + rnd()*r.w;
    pos[i*3+1] = 0.3 + rnd()*(h-0.6);
    pos[i*3+2] = zT - rnd()*r.d;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: style.emit, size: 0.035, transparent: true, opacity: 0.32, depthWrite: false
  }));
  g.add(dust);

  /* dos focos reales por sector (el resto es luz emisiva + ambiente) */
  for(const fz of [0.5]){
    const L = new THREE.PointLight(style.emit, style.lightI, 58, 1.35);
    L.position.set(r.x + r.w/2, h-0.45, zT - r.d*fz);
    g.add(L);
    this.lights.push({ room:id, color:style.emit, light:L, base:style.lightI,
                       strip:emitMat, ambHex:new THREE.Color(style.emit) });
  }
};

/* baldosas "noclip": al pisar una, el parpadeo te deja en el otro nivel */
World.prototype.buildShiftGates = function(){
  const pairs = [
    { from:'N1', to:'N2', c:4,  row:6  },
    { from:'N2', to:'N1', c:14, row:11 },
    { from:'N1', to:'N2', c:16, row:14 },
  ];
  const g = new THREE.Group();
  this.scene.add(g);
  for(const pr of pairs){
    const src = ROOMS[pr.from], dst = ROOMS[pr.to];
    if(!src || !dst) continue;
    const meta = this._sectorMeta[pr.from] || { cell:6 };
    const cell = meta.cell || 6;
    const x = src.x + (pr.c+0.5)*cell;
    const z = src.z - (pr.row+0.5)*cell;
    let dx = (dst.x + (pr.c+0.5)*cell) - x;
    let dz = (dst.z - (pr.row+0.5)*cell) - z;
    /* el destino debe ser suelo firme, no una pared */
    const offs = [[0,0],[2,0],[-2,0],[0,2],[0,-2],[2,2],[-2,-2]];
    for(const o of offs){
      if(this.canStand(x+dx+o[0], z+dz+o[1])){ dx += o[0]; dz += o[1]; break; }
    }
    this.shiftGates.push({ x, z, dx, dz, from:pr.from, to:pr.to });
    const tileMat = new THREE.MeshStandardMaterial({
      color: pr.from==='N2' ? 0x24282a : 0x3a3320, roughness:0.85, metalness:0.05 });
    const innerMat = new THREE.MeshStandardMaterial({
      color: pr.from==='N2' ? 0x3c4245 : 0x6b5f38, roughness:0.7, metalness:0.05 });
    this.box(g, 1.7, 0.014, 1.7, x, 0.008, z, tileMat);
    this.box(g, 1.25, 0.018, 1.25, x, 0.01, z, innerMat);
  }
};

/* alcoba de salida: puerta verde brillante al fondo de N3 */
World.prototype.buildExitAlcove = function(){
  const r = ROOMS.N3; if(!r) return;
  const g = new THREE.Group();
  this.scene.add(g);
  const southZ = r.z - r.d;
  const doorMat = new THREE.MeshBasicMaterial({ color: 0x39e86a });
  const frameMat = new THREE.MeshStandardMaterial({ color:0x1c2420, roughness:0.5, metalness:0.4 });
  this.box(g, 2.3, 3.0, 0.1, 0, 1.5, southZ+0.24, frameMat);
  this.box(g, 1.9, 2.7, 0.08, 0, 1.35, southZ+0.28, doorMat);
  this.addExitSign(g, 0, 3.25, southZ+0.42, Math.PI);
  const L = new THREE.PointLight(0x46ff7a, 1.15, 11, 1.5);
  L.position.set(0, 2.2, southZ+1.4);
  g.add(L);
  this.lights.push({ room:'N3', color:0x46ff7a, light:L, base:1.15,
                     strip:doorMat, ambHex:new THREE.Color(0x39e86a) });
  this.exitZone = { x:0, z:southZ+2.1, r:2.1 };
};

World.prototype.buildSectors = function(){
  if(!ROOMS.N1) return;
  this.buildSector('N1', 1337);
  this.buildSector('N2', 4242);
  this.buildShiftGates();
  this.buildExitAlcove();
};

/* punto firme al azar dentro de un sector (centro de celda sin pared) */
World.prototype.sectorPoint = function(id){
  const r = ROOMS[id]; if(!r) return null;
  const meta = this._sectorMeta[id] || { cell:6, cols:Math.round(r.w/6), rows:Math.round(r.d/6) };
  for(let t=0; t<90; t++){
    const c = Math.floor(Math.random()*meta.cols);
    const row = Math.floor(Math.random()*meta.rows);
    const x = r.x + (c+0.5)*meta.cell;
    const z = r.z - (row+0.5)*meta.cell;
    if(this.canStand(x,z)) return { x, z, yaw: Math.random()*Math.PI*2 };
  }
  return { x:r.x + r.w/2, z:r.z - r.d/2, yaw:0 };
};

/* ============================================================ */
/*  LA ENTIDAD QUE SALE DE LA PARED                             */
/* ============================================================ */
World.prototype.flicker = function(t){
  const dim = (this.entityDim != null) ? this.entityDim : 1;
  for(const L of this.lights){
    if(!L.light) continue;
    // ligero temblor de fluorescente
    let f = 0.92 + 0.08*Math.sin(t*7 + L.light.position.z) + (Math.random()<0.004 ? -0.35 : 0);
    // cuando hay algo escondido, las luces se vuelven locas
    if(dim < 0.9){
      f *= (Math.random() < 0.1) ? 0.25 : 1;
    }
    L.light.intensity = L.base*Math.max(0.12, f*dim);
    if(L.strip){
      const k = Math.max(0.06, dim);
      L.strip.color.copy(L.ambHex).multiplyScalar(k);
      L.strip.needsUpdate = false;
    }
  }
  // el letrero de neón y los carteles también se apagan
  if(this.neonMat && this.neonHex){
    this.neonMat.color.copy(this.neonHex).multiplyScalar(Math.max(0.05, dim));
  }
};

World.prototype.buildEntity = function(){
  // dos sprites: cuerpo entero (aparición) y medio cuerpo (asomando)
  const mkSprite = (name, w, h)=>{
    const img = this.images[name];
    const cv = document.createElement('canvas');
    cv.width = 520; cv.height = Math.round(520*(h/w)/ (this.images[name] ? 1 : 1));
    const cx = cv.getContext('2d');
    if(img){
      cv.width = 520;
      cv.height = Math.round(520*img.height/img.width);
      cx.drawImage(img, 0, 0, cv.width, cv.height);
    }
    const tex = new THREE.CanvasTexture(cv);
    const mat = new THREE.MeshBasicMaterial({ map:tex, transparent:true, opacity:0, side:THREE.DoubleSide, depthWrite:false });
    mat.color.setHex(0x93a09a);   // pálido, apagado
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w*cv.height/cv.width), mat);
    mesh.visible = false;
    mesh.renderOrder = 5;
    this.scene.add(mesh);
    return mesh;
  };

  this.entity      = mkSprite('entity_stand', 1.7, 2.45);    // ~2,45 m: más alta que un humano
  this.entityPeek  = mkSprite('entity',       2.6, 2.2);     // medio cuerpo
  this.entityPeek.visible = false;

  // luz fría y tenue
  this.entityLight = new THREE.PointLight(0xa8c0b8, 0, 9, 1.8);
  this.scene.add(this.entityLight);

  this.entityDim = 1;
  this.onEntityEvent = null;

  if(this.entityState){
    this.entityState.busy = false;
    this.entityState.phase = 'idle';
  }
};

World.prototype.entityEmit = function(evt, data){
  if(typeof this.onEntityEvent === 'function') this.onEntityEvent(evt, data || {});
};

/* ------------------------------------------------------------ */
/*  LA CRIATURA                                                   */
/*  1) Aparece de pie, LEJOS, en el pasillo/habitación siguiente  */
/*  2) Se queda quieta mirándote (2–3 s) mientras las luces       */
/*     se apagan y el corazón se acelera                          */
/*  3) Se LANZA hacia ti a velocidad imposible (0.55–0.75 s)      */
/*     con un golpe de sonido y la pantalla en rojo               */
/*  4) A 40 cm de tu cara: pantalla negra. Al volver, ya no está. */
/* ------------------------------------------------------------ */

World.prototype.entityTry = function(px, pz, viewYaw){
  const e = this.entityState;
  if(e.busy || this.entityCd > 0) return false;

  const fx = -Math.sin(viewYaw || 0), fz = -Math.cos(viewYaw || 0);

  // en pasillos (backrooms): avanza mirando hasta la pared y aparece al fondo
  let scanBest = null;
  {
    let clear = 0;
    while(clear < 16 && this.canStand(px+fx*(clear+0.6), pz+fz*(clear+0.6))) clear += 0.6;
    if(clear >= 5.5){
      const dd = Math.min(clear-1.0, 14);
      const tx = px+fx*dd, tz = pz+fz*dd;
      const roomId = this.roomAt(tx, tz);
      if(roomId && this.canStand(tx, tz)) scanBest = { x:tx, z:tz, dist:dd, room:roomId };
    }
  }

  // busca un punto enfrente, en línea recta, a 7–16 m, que sea "habitación"
  let best = scanBest;
  for(const dist of (best ? [] : [10, 13, 16, 19, 8, 22])){
    for(const off of [0, 0.8, -0.8, 1.6, -1.6]){
      const rightX = Math.cos(viewYaw || 0), rightZ = -Math.sin(viewYaw || 0);
      const tx = px + fx*dist + rightX*off;
      const tz = pz + fz*dist + rightZ*off;
      const roomId = this.roomAt(tx, tz);
      if(!roomId) continue;
      const r = ROOMS[roomId];
      // debe caber con margen
      if(tx < r.x+0.9 || tx > r.x+r.w-0.9 || tz > r.z-0.9 || tz < r.z-r.d+0.9) continue;
      if(!this.canStand(tx,tz)) continue;
      // no debe haber una pared entre medias: comprobación por muestreo
      let blocked = false;
      for(let t=0.15; t<1; t+=0.07){
        const sx = px + (tx-px)*t, sz = pz + (tz-pz)*t;
        if(!this.canStand(sx, sz)){ blocked = true; break; }
      }
      if(blocked) continue;
      best = { x:tx, z:tz, dist, room:roomId };
      break;
    }
    if(best) break;
  }
  if(!best) return false;

  e.busy = true;
  e.phase = 'stare';
  e.t0 = performance.now();
  e.sx = best.x; e.sz = best.z;
  e.px0 = px; e.pz0 = pz;
  e.room = best.room;
  e.dist0 = best.dist;
  e.stareT = 1.8 + Math.random()*1.0; e.chaseSpeed = 2.55; e.losT = 0; e.stuckT = 0; e.lastT = performance.now();
  e.lungeT = 0.68 + Math.random()*0.18;      // 0.68–0.86 s de carrera
  e.startYaw = Math.atan2(-(px-best.x), -(pz-best.z));

  const ent = this.entity;
  ent.visible = true;
  ent.material.opacity = 0;
  ent.position.set(best.x, 1.05, best.z);    // pies en el suelo (centro a 1,05 m)
  ent.rotation.set(0, e.startYaw, 0);
  ent.scale.setScalar(1);
  ent.rotation.x = 0;

  this.entityDim = 1;
  if(this.entityLight){
    this.entityLight.position.set(best.x, 2.1, best.z);
    this.entityLight.intensity = 0;
  }
  this.entityEmit('appear', { dist: best.dist });
  return true;
};

World.prototype.entityInfo = function(px, pz, yaw){
  const ent = this.entity.visible ? this.entity : (this.entityPeek.visible ? this.entityPeek : this.entity);
  const dx = ent.position.x - px, dz = ent.position.z - pz;
  const dist = Math.hypot(dx, dz) || 1;
  const rightX = Math.cos(yaw||0), rightZ = -Math.sin(yaw||0);
  const pan = Math.max(-1, Math.min(1, (dx*rightX + dz*rightZ)/dist));
  let ang = 0;
  if(yaw != null){
    const toYaw = Math.atan2(-dx, -dz);
    ang = Math.abs(((toYaw - yaw + Math.PI*3) % (Math.PI*2)) - Math.PI);
  }
  return { pan, dist, ang };
};

World.prototype.entityDist = function(px, pz){
  const ent = this.entity.visible ? this.entity : (this.entityPeek.visible ? this.entityPeek : null);
  if(!ent) return 99;
  return Math.hypot(ent.position.x - px, ent.position.z - pz);
};

World.prototype.entityAngle = function(px, pz, yaw){
  const ent = this.entity.visible ? this.entity : (this.entityPeek.visible ? this.entityPeek : null);
  if(!ent) return Math.PI;
  const dx = ent.position.x - px, dz = ent.position.z - pz;
  const toYaw = Math.atan2(-dx, -dz);
  return Math.abs(((toYaw - yaw + Math.PI*3) % (Math.PI*2)) - Math.PI);
};

World.prototype.entityUpdate = function(){
  const e = this.entityState;
  const ent = this.entity;
  if(!e.busy || !ent){
    if(this.entityLight) this.entityLight.intensity *= 0.9;
    this.entityDim += (1 - this.entityDim)*0.05;
    return;
  }
  const t = (performance.now() - e.t0)/1000;
  const px = S_playerX, pz = S_playerZ;

  if(e.phase === 'stare'){
    // de pie, quieta, mirándote fijo. Solo respira (balanceo mínimo)
    ent.position.set(e.sx, 1.05 + Math.sin(t*1.6)*0.012, e.sz);
    ent.material.opacity = Math.min(1, t*1.6);
    // te sigue con la cabeza
    ent.rotation.y = Math.atan2(-(px - e.sx), -(pz - e.sz));
    // luz tenue y fría sobre ella
    if(this.entityLight) this.entityLight.intensity = Math.min(4.5, t*3);
    // las luces de la sala se apagan (oscuridad creciente)
    const k = Math.min(1, t/e.stareT);
    this.entityDim = 1 - k*0.82;
    if(t >= e.stareT){
      e.phase = 'lunge';
      e.t0 = performance.now();
      e.lungeFrom = { x:ent.position.x, z:ent.position.z };
      this.entityEmit('lunge', { dist: Math.hypot(ent.position.x-px, ent.position.z-pz) });
    }
  } else if(e.phase === 'lunge'){
    // CAZA: te persigue por el mapa. Correr (3,9) le gana por poco en recta;
    // lo que te salva es romper su linea de vision unos segundos.
    const now = performance.now();
    const dtc = Math.min(0.05, Math.max(0.001, (now-(e.lastT||now))/1000));
    e.lastT = now;
    e.chaseSpeed = Math.min(3.82, (e.chaseSpeed||2.55) + dtc*0.22);
    const dx = px-ent.position.x, dz = pz-ent.position.z;
    const dist = Math.hypot(dx,dz) || 0.001;
    let los = true;
    const steps = Math.max(2, Math.floor(dist/1.2));
    for(let i=1;i<steps;i++){
      const tt = i/steps;
      if(!this.canStand(ent.position.x+dx*tt, ent.position.z+dz*tt)){ los = false; break; }
    }
    if(los) e.losT = 0; else e.losT = (e.losT||0) + dtc;
    const vx = dx/dist*e.chaseSpeed*dtc, vz = dz/dist*e.chaseSpeed*dtc;
    const ox = ent.position.x, oz = ent.position.z;
    if(this.canStand(ox+vx, oz)) ent.position.x = ox+vx;
    if(this.canStand(ent.position.x, oz+vz)) ent.position.z = oz+vz;
    const moved = Math.hypot(ent.position.x-ox, ent.position.z-oz);
    if(moved < e.chaseSpeed*dtc*0.25) e.stuckT = (e.stuckT||0)+dtc; else e.stuckT = 0;
    ent.position.y = 1.05 + Math.abs(Math.sin(now*0.009))*0.09;
    ent.rotation.y = Math.atan2(-(px-ent.position.x), -(pz-ent.position.z));
    ent.rotation.x = 0.05*Math.sin(now*0.011);
    ent.material.opacity = Math.min(1, ent.material.opacity + dtc*2.2);
    ent.scale.setScalar(1 + Math.sin(now*0.006)*0.03);
    if(this.entityLight){
      this.entityLight.position.set(ent.position.x, 2.1, ent.position.z);
      this.entityLight.intensity = 3.2;
    }
    this.entityDim = los ? Math.max(0.22, Math.min(0.75, dist/20)) : 0.5;
    const dist2 = Math.hypot(px-ent.position.x, pz-ent.position.z);
    if(dist2 < 1.15){
      e.phase = 'blackout'; e.t0 = performance.now();
      this.entityEmit('blackout', {});
    } else if(e.losT > 3.2 && dist2 > 13){
      e.phase = 'vanish'; e.t0 = performance.now(); e.nextCd = 14 + Math.random()*14;
      this.entityEmit('lost', {});
    } else if(e.stuckT > 1.1){
      e.stuckT = 0;
      if(this.entityReposition(px, pz)) e.losT = 0;
    }
  } else if(e.phase === 'vanish'){
    ent.material.opacity = Math.max(0, ent.material.opacity - 0.03);
    if(this.entityLight) this.entityLight.intensity *= 0.85;
    this.entityDim += (1-this.entityDim)*0.06;
    if((performance.now()-e.t0) > 650 || ent.material.opacity <= 0.02) this.entityDone();
  } else if(e.phase === 'blackout'){
    // pantalla negra, ella desaparece y tú reapareces en otro sitio
    ent.visible = false;
    ent.material.opacity = 0;
    if(this.entityLight) this.entityLight.intensity = 0;
    this.entityDim = 1;
    if(t > 1.15){
      e.phase = 'wake';
      e.t0 = performance.now();
      this.entityEmit('teleport', {});
    }
  } else if(e.phase === 'wake'){
    if(t > 0.9){
      this.entityDone();
    }
  }
};

World.prototype.entityReposition = function(px, pz){
  const ent = this.entity;
  const angs = [0, 0.8, 1.6, 2.4, 3.1, 3.9, 4.7, 5.5];
  for(const a of angs){
    for(const d of [8, 11, 14]){
      const tx = px + Math.sin(a)*d, tz = pz + Math.cos(a)*d;
      if(!this.roomAt(tx,tz) || !this.canStand(tx,tz)) continue;
      let blocked = false;
      for(let t=0.15; t<1; t+=0.12){
        if(!this.canStand(px+(tx-px)*t, pz+(tz-pz)*t)){ blocked = true; break; }
      }
      if(blocked) continue;
      ent.position.set(tx, 1.05, tz);
      ent.material.opacity = 0;
      return true;
    }
  }
  return false;
};

World.prototype.entityRetreat = function(){ /* ya no se usa */ };

World.prototype.entityDone = function(){
  const e = this.entityState;
  this.entity.visible = false;
  this.entity.material.opacity = 0;
  this.entityPeek.visible = false;
  this.entityPeek.material.opacity = 0;
  this.entity.rotation.set(0,0,0);
  this.entity.scale.set(1,1,1);
  if(this.entityLight) this.entityLight.intensity = 0;
  this.entityDim = 1;
  e.busy = false;
  e.phase = 'idle';
  this.entityCd = (e.nextCd != null ? e.nextCd : 28 + Math.random()*26); e.nextCd = null;
};

World.prototype.entityCool = function(dt, px, pz){
  if(px != null) this.setPlayer(px, pz);
  if(this.entityCd > 0) this.entityCd -= dt;
  this.entityUpdate();
};

/* ============================================================ */
/*  CONSULTAS                                                   */
/* ============================================================ */
/* libre = dentro de alguna sala (con margen) o zona de puerta */
World.prototype.free = function(x, z){
  const rad = 0.34;
  for(const d of this.doorZones){
    if(x > d.x0+rad*0.3 && x < d.x1-rad*0.3 && z > d.z0 && z < d.z1) return true;
    if(z > d.z0+rad*0.3 && z < d.z1-rad*0.3 && x > d.x0 && x < d.x1) return true;
  }
  for(const k in this.rooms){
    const r = ROOMS[k];
    if(x > r.x+rad && x < r.x+r.w-rad && z < r.z-rad && z > r.z-r.d+rad) return true;
  }
  return false;
};

/* movimiento con colisión: paredes sólidas salvo en huecos de puerta */
World.prototype.canStand = function(x, z){
  const rad = 0.34;
  if(this.colliders){
    for(const c of this.colliders){
      if(x > c.x0-rad*0.55 && x < c.x1+rad*0.55 && z > c.z0-rad*0.55 && z < c.z1+rad*0.55) return false;
    }
  }
  for(const k in this.rooms){
    const r = ROOMS[k];
    // dentro de la sala (margen)
    if(x > r.x+rad && x < r.x+r.w-rad && z < r.z-rad && z > r.z-r.d+rad) return true;
  }
  // cruzar la línea de una puerta
  for(const d of this.doorZones){
    const insideX = x > d.x0+rad && x < d.x1-rad;
    const insideZ = z > d.z0+rad && z < d.z1-rad;
    if(d.x1-d.x0 > d.z1-d.z0){ // puerta en eje z
      if(insideX && z > d.z0-0.6 && z < d.z1+0.6) return true;
    } else {
      if(insideZ && x > d.x0-0.6 && x < d.x1+0.6) return true;
    }
  }
  return false;
};

World.prototype.roomAt = function(x, z){
  for(const k in this.rooms){
    const r = ROOMS[k];
    if(x > r.x && x < r.x+r.w && z < r.z && z > r.z-r.d) return k;
  }
  return null;
};

World.prototype.ambience = function(x, z){
  const k = this.roomAt(x, z);
  return k ? { id:k, amb: ROOMS[k].amb } : { id:null, amb:'tile' };
};

World.prototype.teleportRoom = function(id, ox, oz){
  const r = ROOMS[id];
  return { x: r.x + r.w/2 + (ox||0), z: r.z - r.d/2 + (oz||0) };
};

window.World = World;
window.WORLD_ROOMS = ROOMS;
window.WORLD_SPAWN = SPAWN;
})();
