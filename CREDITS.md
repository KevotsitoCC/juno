# Créditos de audio — JUNO

La música y el ambiente son **CC0 (dominio público)**. Los efectos de la sección "Pixabay" usan la
**Licencia de contenido de Pixabay**: uso gratis en juegos, también comercial, sin dar crédito obligatorio
(no se pueden revender sueltos). En los dos casos damos crédito a sus autores.
Los efectos que no están en esta lista (escáner, monedas, billetes, impresora, trapo, etc.)
se generan con código en `src/audio/sfx.js`.

Archivos en `public/audio/`. Los CC0 se descargaron de OpenGameArt (licencia revisada el 2026-12-15); los de Pixabay, el 2026-12-16.

## Música de la tienda (se turnan)
| Archivo | Pista | Autor | Licencia | Fuente |
|---|---|---|---|---|
| `music/apple_cider.ogg` | Apple Cider | Zane Little Music | CC0 | https://opengameart.org/content/apple-cider |
| `music/urban_shop.ogg` | Urban Shop | MintoDog | CC0 | https://opengameart.org/content/urban-shop |
| `music/chill_lofi.mp3` | Chill lofi inspired | omfgdude | CC0 | https://opengameart.org/content/chill-lofi-inspired |
| `music/hot_springs_town.ogg` | Hot Springs Town | Kistol | CC0 | https://opengameart.org/content/hot-springs-town |

## Música de la computadora (JUNO OS)
| Archivo | Pista | Autor | Licencia | Fuente |
|---|---|---|---|---|
| `music/computer_8bit_bossa.mp3` | Bossa Nova (8bit) | Joth | CC0 | https://opengameart.org/content/bossa-nova |

## Ambiente de la calle
| Archivo | Pista | Autor | Licencia | Fuente |
|---|---|---|---|---|
| `ambience/birds_wind.ogg` | Birds and Wind - Ambient | Spring Spring | CC0 | https://opengameart.org/node/93987 |
| `ambience/birds.ogg` | Ambient Bird Sounds | isaiah658 | CC0 | https://opengameart.org/content/ambient-bird-sounds |

## Efectos
| Archivo | Sonido | Autor | Licencia | Fuente |
|---|---|---|---|---|
| `sfx/doorbell.flac` | Doorbell (campanita al entrar) | frosty ham | CC0 | https://opengameart.org/content/doorbell |

## Efectos de Pixabay (2026-12-16, elegidos por el equipo)
Recortados, en mono y aligerados con `tools/blender/sfx_prep.py` (`public/audio/sfx/*.ogg`). Licencia: Pixabay Content License.
| Archivo | Sonido original | Autor | Fuente |
|---|---|---|---|
| `sfx/sale_kaching.ogg` | Cash Register (Kaching) | Modestas123123 | https://pixabay.com/sound-effects/film-special-effects-cash-register-kaching-sound-effect-125042/ |
| `sfx/sale_purchase.ogg` | Cash Register Purchase | freesound_community | https://pixabay.com/sound-effects/film-special-effects-cash-register-purchase-87313/ |
| `sfx/door_bell.ogg` | Shop door bell (primer timbrazo) | freesound_community | https://pixabay.com/sound-effects/film-special-effects-shop-door-bell-6405/ |
| `sfx/box_drop.ogg` | Dropping cardboard box | OxidVideos | https://pixabay.com/sound-effects/dropping-cardboard-box-453026/ |
| `sfx/splash.ogg` | Tiny Splash | freesound_community | https://pixabay.com/sound-effects/film-special-effects-tiny-splash-83778/ |
| `sfx/flies_loop.ogg` | Flies buzzing (loop) | freesound_community | https://pixabay.com/sound-effects/nature-flies-buzzing-47157/ |
| `sfx/clock_chime.ogg` | Clock Chime | freesound_community | https://pixabay.com/sound-effects/film-special-effects-clock-chime-88027/ |
| `sfx/truck_rev.ogg`, `sfx/truck_idle_loop.ogg` | Truck starting (arrancón y ralentí) | freesound_community | https://pixabay.com/sound-effects/city-truck-starting-83415/ |
| `sfx/truck_brake.ogg` | air_brakes_loud_fade_out | freesound_community | https://pixabay.com/sound-effects/film-special-effects-air-brakes-loud-fade-out-96993/ |
| `sfx/page_a.ogg` | Page flip (smaller page) | OxidVideos | https://pixabay.com/sound-effects/page-flip-smaller-page-453027/ |
| `sfx/page_b.ogg` | Turning Page in a Book | XpMonster | https://pixabay.com/sound-effects/film-special-effects-turning-page-in-a-book-419580/ |
| `sfx/drawer_open.ogg` | Opening and Closing a Drawer (la abierta) | freesound_community | https://pixabay.com/sound-effects/film-special-effects-opening-and-closing-a-drawer-100114/ |
| `sfx/drawer_close.ogg` | Close drawer | FireFly_7 | https://pixabay.com/sound-effects/film-special-effects-close-drawer-604605/ |
| `sfx/rooster.ogg` | Rooster Crowing | DRAGON-STUDIO | https://pixabay.com/sound-effects/nature-rooster-crowing-364473/ |
| `sfx/chuy_bell.ogg` | Ice Cream Bell Ring | Jerryblessed | https://pixabay.com/sound-effects/film-special-effects-ice-cream-bell-ring-556152/ |
| `sfx/pc_startup.ogg` | 8Bit Computer Startup (inicio) | freesound_community | https://pixabay.com/sound-effects/technology-8bit-computer-startup-66972/ |
| `sfx/notice.ogg` | Soft Notification | Universfield | https://pixabay.com/sound-effects/film-special-effects-soft-notification-146623/ |
| `sfx/prota_jump.ogg` | Cartoon jump | freesound_community | https://pixabay.com/sound-effects/film-special-effects-cartoon-jump-6462/ |

## Ambiente de noche
| Archivo | Pista | Autor | Licencia | Fuente |
|---|---|---|---|---|
| `ambience/crickets.mp3` | Crickets Ambient Noise - loopable | Wolfgang_ | CC0 | https://opengameart.org/content/crickets-ambient-noise-loopable |

## Efectos sintetizados (sin archivo)
Cajón de la caja registradora, "swosh" al girar la mirada, microondas (zumbido y "¡ding!"), agua del
garrafón y café, arrastre de objetos y muebles, bolsa de papel y cascos de la burrocebra: se generan
con código en `src/audio/WorldSounds.js`. El "pop" suave al colocar o guardar un mueble está en
`src/audio/sfx.js` (softPop), igual que el "swoosh" al girar el Plano y abrir la libreta (swish), los pasos de
los clientes (step) y el "mm-mm" del cliente molesto (grumble). Son trabajo original del proyecto.
