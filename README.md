# SIN SEÑALES

> Reconstrucción con imágenes de reemplazo: los archivos originales no estaban incluidos en el código recibido. Los escenarios 3D y las texturas generadas por el proyecto se conservan; manos, criatura, cuadros y otras imágenes fueron recreadas.


Juego de exploración liminal en 3D con las 8 fotografías como referencia del mapa.

**Versión 6** — mapas ampliados y dos niveles backrooms enormes con laberinto real,
colisiones, polvo en la luz y trastos abandonados. La criatura ahora te caza:
correr le gana por poco en recta, pero lo que te salva es romper su línea de visión.
Pisa una baldosa rara y el lugar cambia sin que te des cuenta; la puerta verde
baja un nivel… y nunca sales.

## Cómo jugar
Abre `index.html` (o la preview en vivo) → pulsa **ENTRAR**.

- **WASD / flechas** — moverte
- **Ratón** — mirar (clic para capturar el puntero)
- **Shift** — correr
- **Esc** — pausa
- Móvil: joystick izquierdo + arrastrar en la zona derecha.

## El mapa (hecho a mano según las fotos)
Una cadena de salas donde cada una está basada en su referencia:

| Zona | Foto | Qué reproduce |
|------|------|----------------|
| A | OIP-2 | Túnel de azulejos cian con franja y apliques |
| B | OIP-4 | Restaurante de damero rosa, mostrador de mármol y mesas |
| C | OIP-5 | Galería del centro comercial: columnas, escaparates y el globo de nieve |
| D | OIP-8 | Pasillo rosa con pared acanalada y cuadros |
| E | OIP-3 (dcha.) | Sala de la máquina expendedora iluminada |
| F | OIP-3 (izq.) | Piscina con tobogán, seta gigante y la rana |
| G | OIP-7 | Patio de ventanas con jardín |
| H | OIP-6 | Pasillo brutalista con ventanas de doble altura |
| I | OIP.jpg | Callejón de Hong Kong con persianas y rótulos |

## Nivel de detalle (pase de realismo)

Todo está construido en 3D pieza a pieza, sin atajos:

- **Suelos y paredes**: la textura mantiene su densidad real (baldosas de 30×30, azulejos,
  adoquines...) gracias a coordenadas UV ajustadas por paño, no a materiales estirados.
- **Rodapié y cornisa** perfilados en las 4 paredes de cada sala, con junta y bisel.
- **Puertas completas**: marco, tapajuntas, umbral metálico, bisagras, bocallave,
  placa de manilla, barra antipánico y cierrapuertas hidráulico.
- **Señalética**: letrero verde de **SALIDA** sobre cada dintel, extintores con soporte,
  papeleras, cuadros eléctricos con diferenciales, interruptores y tomas.
- **Techo**: luminarias con difusor, rociadores contra incendios, rejillas de ventilación,
  vigas de hormigón (sala H) y lucernarios con barrotes (callejón I).
- **Por sala**: bancos de mármol y columnas (C), globo de nieve con cúpula de cristal,
  base lacada y copete de latón (C), seta gigante con láminas y motas (F), rana y tobogán (F),
  mostrador con caja registradora (B), nevera con botellas (B), máquina expendedora con
  estantes y latas (E), pilares de hormigón con juntas de encofrado (H), barandillas y
  canaletas de desagüe (F/H/I).

## La criatura
De vez en cuando, **una figura alta y delgada aparece de pie al fondo del pasillo**,
lejos, dentro de tu línea de visión. No se mueve. No hay música. Solo está ahí.

- **Acecho (3–4 s):** se queda quieta, con la cabeza siguiéndote. Las fluorescentes
  empiezan a morir una a una hasta que casi no ves nada, el zumbido sube, suena un
  drone grave, su respiración húmeda y un latido cada vez más rápido.
- **Caza:** tras acecharte unos segundos, corre hacia ti por el mapa. Si te toca,
  todo se apaga y despiertas en otro lugar. Si rompes su vista unos segundos, la pierdes.
- **Apagón:** la pantalla se va a negro del todo durante ~1,2 s. Silencio.
- **Despertar:** te despiertas en otra sala del complejo. La criatura ya no está.

Nunca aparece de golpe: primero está *lejos*, quieta y mirándote, y solo entonces
ataca. El miedo se acumula mientras tanto — las luces bajan, la cámara tiembla, las
manos de la UI tiemblan, entra un filtro rojo-negro, sube el grano y el corazón se
acelera. Después de un susto hay un margen de 28–54 s antes de que pueda volver.

## Niveles enormes (versión 6)

Tras el callejón (I) se abren dos niveles backrooms de 120×108 m cada uno, con
laberinto generado por semilla, paredes con colisión, pilares, fluorescentes
(apagadas algunas), sillas, cajas, armarios, cables y polvo flotando:

- **N1** — laberinto amarillo clásico, techo bajo.
- **N2** — laberinto de hormigón oscuro, techo alto.
- **N3** — alcoba final con la puerta verde brillante.

Jugabilidad: la criatura te persigue por todo el mapa; las baldosas “noclip”
cambian tu nivel con un parpadeo casi imperceptible al pisarlas, y la puerta
verde de N3 baja un nivel (Nivel 2, 3…) con la criatura a tus espaldas.

## Renderizado (motor PBR)
Todo el complejo usa **materiales PBR reales**, no texturas planas:

- **Superficies 1024 px generadas por código** (`tools/gen_textures.py`): azulejo
  cerámico con lechada y bisel, terrazo de damero con motas de piedra, mármol con
  vetas finas, hormigón con fisuras y eflorescencias, techo acústico con perfilería,
  adoquín, asfalto, agua y hierba. Cada una con su **mapa de normales** y su
  **mapa de rugosidad**.
- **Densidad de texel física:** cada textura cubre un tamaño real en metros, así los
  azulejos y las placas tienen escala correcta y nada queda estirado.
- **Reflejos de entorno (IBL)** en suelos pulidos, azulejo y cristal.
- **Postprocesado:** bloom real (UnrealBloomPass), tone mapping ACES, viñeta,
  grano de película animado y aberración cromática en los bordes que sube con el miedo.
- Geometría fusionada por material para que rinda bien.

## Sonido
100% procedural (WebAudio): pasos distintos según la sala, respiración del jugador,
drone, crujidos, susurros, latido y todo el audio del encuentro (drone de acecho con
su respiración, latido acelerado, golpe del salto y caída de la corriente en el apagón).

## Estructura
```
index.html          UI / HUD / manos / filtros de miedo
js/three.min.js     motor 3D
js/post.js          addons de postprocesado (bloom, composer, shaders)
js/audio.js         audio procedural
js/world.js         mapa, decoraciones por foto y criatura
js/main.js          jugador, cámara, manos, miedo y loop
assets/surf/        superficies PBR (albedo + normal + rugosidad)
assets/             manos, criatura, texturas complementarias
tools/gen_textures.py   generador de las superficies
dev/shots/          capturas de pruebas
```

## Controles
- **WASD / flechas** — moverte
- **Ratón** — mirar (clic para capturar)
- **Shift** — correr
- **Esc** — pausa
