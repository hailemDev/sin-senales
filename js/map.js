/* ============================================================
   SIN SEÑALES — map.js
   MAPA HECHO A MANO según las 8 fotos de referencia.
   Cada zona reproduce la geometría, colores y objetos de su foto:

   A  Túnel de azulejos cian (OIP-2)         → rampa descendente y curva
   B  Restaurante damero rosa (OIP-4)        → mostrador de mármol, mesas
   C  Galería del centro comercial (OIP-5)   → columnas, escaparates, globo de nieve
   D  Pasillo rosa curvo (OIP-8)             → pared acanalada, cuadros, curva
   E  Sala de la máquina (OIP-3 der.)        → pasillo-beige, Pepsi, esquina
   F  Piscina con tobogán (OIP-3 izq.)       → agua, seta, rana, rampa
   G  Patio de ventanas (OIP-7)              → muro con rejilla, jardín
   H  Pasillo brutalista (OIP-6)             → ventanas de doble altura
   I  Callejón de Hong Kong (OIP.jpg)        → persianas, rótulos, asfalto
   ============================================================ */
(function(){
'use strict';

const MAP = {
  rooms: {
    A: { x:0,    z:0,    w:4.6,  d:22,  h:3.0, cx:0,  cz:-11,  rot:0,  name:'pasillo',   doorW:2.2 },
    B: { x:0,    z:-22,  w:12,   d:26,  h:3.8, cx:-2, cz:-35,  rot:0,  name:'salon',     doorW:2.6 },
    C: { x:8,    z:-41,  w:24,   d:16,  h:4.2, cx:20, cz:-49,  rot:0,  name:'galeria',   doorW:2.6 },
    D: { x:0,    z:-49,  w:4,    d:10,  h:3.0, cx:2,  cz:-54,  rot:0,  name:'pasillo',   doorW:2.2 },
    E: { x:0,    z:-59,  w:4.2,  d:10,  h:3.2, cx:2.1,cz:-64,  rot:0,  name:'pasillo',   doorW:2.2 },
    F: { x:-2.1, z:-69,  w:14,   d:22,  h:4.6, cx:4.9,cz:-80,  rot:0,  name:'piscina',   doorW:2.4 },
    G: { x:0,    z:-91,  w:16,   d:16,  h:6.0, cx:8,  cz:-99,  rot:0,  name:'patio',     doorW:2.6 },
    H: { x:0,    z:-107, w:7,    d:28,  h:5.2, cx:3.5,cz:-121, rot:0,  name:'pasillo',   doorW:2.4 },
    I: { x:4,    z:-135, w:15,   d:38,  h:9.0, cx:11.5,cz:-154, rot:0,  name:'calle',     doorW:3.0 },
  },
  /* puertas: huecos en paredes (a = alineado en el eje perpendicular) */
  doors: [
    { a:'A', b:'B', axis:'z', at:-22, from:-1.5, to:1.6, h:2.6 },
    { a:'B', b:'C', axis:'x', at:8,   from:-44,  to:-41,  h:2.6 },
    { a:'C', b:'D', axis:'x', at:0,   from:-54,  to:-52,  h:2.5 },
    { a:'D', b:'E', axis:'z', at:-59, from:0,    to:1.8,  h:2.4 },
    { a:'E', b:'F', axis:'z', at:-69, from:-1,   to:0.8,  h:2.4 },
    { a:'F', b:'G', axis:'z', at:-91, from:1,    to:3.4,  h:2.7 },
    { a:'G', b:'H', axis:'z', at:-107,from:2,    to:4.2,  h:2.6 },
    { a:'H', b:'I', axis:'z', at:-135,from:4,    to:6.4,  h:2.8 },
    { a:'I', b:'A', axis:'z', at:0,   from:-1.2, to:1.2,  h:2.6, loop:true },
  ],
};

window.MAP = MAP;
})();
