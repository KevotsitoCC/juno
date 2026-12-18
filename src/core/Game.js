import * as THREE from 'three';
import { EventBus } from './EventBus.js';
import { createRenderer } from './Renderer.js';
import { World } from '../world/World.js';
import { Store } from '../building/Store.js';
import { Grid } from '../building/Grid.js';
import { FurnitureLayer } from '../building/FurnitureLayer.js';
import { STORE_GRID } from '../building/storeConfig.js';
import { CameraRig } from '../camera/CameraRig.js';
import { ScreenTransition } from '../camera/ScreenTransition.js';
import { ViewManager } from '../views/ViewManager.js';
import { HUD } from '../ui/HUD.js';
import { DayCycle } from '../world/DayCycle.js';
import { CustomerManager } from '../npcs/CustomerManager.js';
import { BASE_LAYOUT } from '../data/storeLayout.js';
import { Progress } from '../progression/Progress.js';
import { StreetVendor } from '../progression/StreetVendor.js';
import { ProductRep } from '../progression/ProductRep.js';
import { Checkout } from '../cashier/Checkout.js';
import { DAY_CONFIG } from '../data/gameConfig.js';
import { CashierInput } from '../cashier/CashierInput.js';
import { CoffeeStation } from '../cashier/CoffeeStation.js';
import { ServiceStation } from '../cashier/ServiceStation.js';
import { Sky } from '../world/Sky.js';
import { Landmarks } from '../world/Landmarks.js';
import { Burrocebra } from '../npcs/Burrocebra.js';
import { Inventory } from '../inventory/Inventory.js';
import { Supplier } from '../inventory/Supplier.js';
import { StockInput } from '../inventory/StockInput.js';
import { Wallet } from '../economy/Wallet.js';
import { Pricing } from '../economy/Pricing.js';
import { Reputation } from '../economy/Reputation.js';
import { Trash } from '../cleaning/Trash.js';
import { BuildMode } from '../customization/BuildMode.js';
import { SaveGame } from './SaveGame.js';
import { RestockMode } from '../restock/RestockMode.js';
import { OpenSign } from '../building/OpenSign.js';
import { PriceTags } from '../building/PriceTags.js';
import { PixelArt } from './PixelArt.js';
import { Ledger } from '../edu/Ledger.js';
import { Settings } from './Settings.js';
import { RegisterScreen } from '../cashier/RegisterScreen.js';
import { STORE } from '../building/storeConfig.js';
import { Computer } from '../computer/Computer.js';
import { Cinematics } from '../camera/Cinematics.js';
import { applyHudScale } from '../ui/hudScale.js';
import { Prota } from '../world/Prota.js';
import { DeliveryTruck } from '../world/DeliveryTruck.js';
import { EventSounds } from '../audio/EventSounds.js';
import { NotebookProp } from '../ui/NotebookProp.js';
import { SpillScrub } from '../cleaning/SpillScrub.js';
import { ClearView } from '../cleaning/ClearView.js';
import { CleanRun } from '../cleaning/CleanRun.js';
import { TrashPick } from '../cleaning/TrashPick.js';
import { Music } from '../audio/Music.js';
import { Radio } from '../audio/Radio.js';
import { TrashBins } from '../cleaning/TrashBins.js';
import { Windows } from '../cleaning/Windows.js';
import { Specials } from '../story/Specials.js';
import { Weather } from '../world/Weather.js';
import { Visitors } from '../story/Visitors.js';
import { Staff } from '../story/Staff.js';
import { Pets } from '../story/Pets.js';
import { Arcades } from '../story/Arcades.js';
import { DeliveryPhone } from '../story/DeliveryPhone.js';
import { ManualPrice } from '../ui/ManualPrice.js';
import { WorldSounds } from '../audio/WorldSounds.js';
import { setSfxEnabled } from '../audio/sfx.js';

/**
 * Orquestador principal. Crea los sistemas, los conecta y ejecuta el bucle.
 * Cada sistema expone update(dt) si necesita lógica por frame.
 */
export class Game {
  constructor({ canvas, uiRoot }) {
    this.events = new EventBus();
    this.renderer = createRenderer(canvas);
    this.settings = new Settings(this.events); // preferencias del jugador (aparte de la partida)
    // Filtro pixel art: solo el mundo 3D (la interfaz HTML queda nítida).
    this.pixelArt = new PixelArt(this.renderer, { enabled: this.settings.get('pixelArt') });
    // Escala del HUD (feedback 2026-12-18): se aplica al empezar, al cambiarla y al cambiar el tamaño de la ventana.
    applyHudScale(uiRoot, this.settings.get('hudScale'));
    window.addEventListener('resize', () => applyHudScale(uiRoot, this.settings.get('hudScale')));
    this.events.on('settings:changed', ({ key, value }) => {
      if (key === 'hudScale') applyHudScale(uiRoot, value);
      if (key === 'pixelArt') this.pixelArt.enabled = !!value;
      if (key === 'sfx') setSfxEnabled(value !== false);
    });

    // Mundo 3D único compartido por las tres vistas.
    this.world = new World();
    this.store = new Store();
    this.world.add(this.store.group);

    this.grid = new Grid(STORE_GRID);
    this.world.add(this.grid.createHelper());

    this.furniture = new FurnitureLayer(this.grid);
    // Etapa 20: la tienda empieza vacía (caja, mueble de atrás y compu) + los muebles que ya compraste.
    this.furniture.load(SaveGame.layout(BASE_LAYOUT));
    this.world.add(this.furniture.group);

    // Etapa 4: existencias, dinero y proveedor.
    this.inventory = new Inventory({ events: this.events, furniture: this.furniture });
    this.wallet = new Wallet({ events: this.events });
    this.progress = new Progress(this); // Etapa 20: lo que has comprado (aparatos, decoración) y ritmo de clientes
    this.pricing = new Pricing({ events: this.events });
    this.priceTags = new PriceTags({ events: this.events, inventory: this.inventory, furniture: this.furniture });

    // Etapa 5: basura y reputación.
    this.trash = new Trash({ events: this.events, floorY: STORE.floorHeight });
    this.world.add(this.trash.group);
    this.reputation = new Reputation({ events: this.events, trash: this.trash });

    // El proveedor necesita la reputación: con más reputación te vende más al día.
    this.supplier = new Supplier({ events: this.events, wallet: this.wallet, inventory: this.inventory, reputation: this.reputation });
    this.supplier.dayOf = () => this.dayCycle?.day ?? 1; // el día 1 los pedidos llegan al momento (bienvenida)
    this.world.add(this.supplier.group);

    // Etapa 2: transcurso del día y clientes autónomos.
    this.dayCycle = new DayCycle({ events: this.events, lighting: this.world.lighting, scene: this.world.scene });
    this.events.on('day:light', ({ night }) => {
      this.store.setNight(night);
      this.world.neighborhood.setNight(night);
      this.world.environment.setNight(night);
    });
    this.store.setNight(Math.max(0, this.dayCycle.night));
    this.world.neighborhood.setNight(Math.max(0, this.dayCycle.night));
    this.world.environment.setNight(Math.max(0, this.dayCycle.night));
    this.customers = new CustomerManager({
      events: this.events,
      store: this.store,
      grid: this.grid,
      furniture: this.furniture,
      dayCycle: this.dayCycle,
      inventory: this.inventory,
      trash: this.trash,
      reputation: this.reputation,
    });
    this.world.add(this.customers.group);
    this.customers.progress = this.progress; // Etapa 20: pocos clientes al principio

    // Caja: atender (productos a la bolsa) y dar el cambio.
    this.checkout = new Checkout({ events: this.events, furniture: this.furniture, customers: this.customers, inventory: this.inventory, trash: this.trash });
    this.registerScreen = new RegisterScreen({ counter: this.checkout.counter, events: this.events, settings: this.settings });

    this.cameraRig = new CameraRig(window.innerWidth / window.innerHeight);
    this.screenTransition = new ScreenTransition();

    // Ambiente (Etapa 13): cielo con nubes y pájaros, Arco de Tijuana al fondo y la burrocebra.
    this.sky = new Sky({ scene: this.world.scene, lighting: this.world.lighting, camera: this.cameraRig.camera });
    this.world.add(this.sky.group);
    this.world.addUpdatable(this.sky);
    this.landmarks = new Landmarks();
    this.world.add(this.landmarks.group);
    this.burrocebra = new Burrocebra({ events: this.events, world: this.world, dayCycle: this.dayCycle });
    this.world.addUpdatable(this.burrocebra);

    this.views = new ViewManager(this);
    // Capa educativa: números del día, metas y conceptos (antes del HUD, que los muestra).
    this.ledger = new Ledger({ events: this.events, settings: this.settings });
    this.ledger.attach(this);
    this.hud = new HUD(uiRoot, this);
    this.cashierInput = new CashierInput({ canvas, game: this, checkout: this.checkout });
    this.coffee = new CoffeeStation({ game: this, checkout: this.checkout }); // café a mano (documento JUNO 2D)
    this.checkout.coffee = this.coffee;
    this.service = new ServiceStation({ game: this, checkout: this.checkout, coffee: this.coffee }); // sopas y microondas (Etapa 19)
    this.checkout.service = this.service;
    this.stockInput = new StockInput({ canvas, game: this });
    this.buildMode = new BuildMode({ canvas, game: this }); // después de StockInput: sus clics van primero
    this.restockMode = new RestockMode({ canvas, game: this }); // vista Reponer: cajas flotantes
    this.openSign = new OpenSign({ store: this.store, canvas, game: this }); // "Abierto/Cerrado" de la puerta
    this.vendor = new StreetVendor(this, canvas); // Etapa 20: Don Chuy y su carrito, algunos días
    this.rep = new ProductRep(this, canvas); // Etapa 20.2: agente que vende los productos que el Mayorista no maneja
    this.computer = new Computer({ game: this, canvas, root: uiRoot }); // Etapa 16: pedidos, banco, estantes y plano
    this.spillScrub = new SpillScrub(this, canvas, uiRoot); // Etapa 17: tallar líquidos con el trapo
    this.clearView = new ClearView(this); // nadie tapa la basura cuando la cámara va a verla
    this.trashPick = new TrashPick(this, canvas, uiRoot); // feedback 2026-12-17: minijuego de recoger la basura
    this.radio = new Radio(this, uiRoot); // feedback 2026-12-17: radio junto a la compu (apagar música, YouTube)
    this.bins = new TrashBins(this); // feedback 2026-12-17: el bote de basura sí ayuda (y se mejora)
    this.customers.bins = this.bins;
    this.windows = new Windows(this, canvas, uiRoot); // feedback 2026-12-17: ventanas sucias para tallar
    this.weather = new Weather(this); // Etapa 25: clima y apagones
    this.customers.weather = this.weather;
    this.visitors = new Visitors(this, canvas); // Etapa 25: perrito, ovni y alien
    this.staff = new Staff(this); // Etapa 26: empleados
    this.pets = new Pets(this); // feedback 2026-12-18: mascotas
    this.arcades = new Arcades(this); // rep 25: maquinitas de la banqueta con niños
    this.deliveryPhone = new DeliveryPhone(this, canvas, uiRoot); // rep 40: pedidos a domicilio por teléfono
    this.manualPrice = new ManualPrice(uiRoot, this); // feedback 2026-12-18: en el apagón se cobra a mano
    this.specials = new Specials(this, canvas); // Etapa 24: ratero, billetes falsos, Don Beto, mañosos
    this.cleanRun = new CleanRun(this, uiRoot); // carrito de limpieza: tocas una basura y el gatito va
    this.notebookProp = new NotebookProp(this, canvas); // Etapa 17: libreta 3D en el mostrador
    this.cinematics = new Cinematics(this); // amanecer al empezar el día y letrero al abrir
    this.prota = new Prota(this); // el gatito del equipo: se ve en Mercado y Manage, saltando tras el mostrador
    this.truck = new DeliveryTruck(this); // camión del proveedor: trae las cajas y se va
    this.supplier.truck = this.truck;
    setSfxEnabled(this.settings.get('sfx') !== false);
    this.music = new Music({ events: this.events, settings: this.settings, views: this.views, dayCycle: this.dayCycle }); // Etapa 19: música y ambiente (al final: escucha los eventos de la compu)
    this.sounds = new WorldSounds(this); // Etapa 19: caja, microondas, agua, arrastre, bolsa y cascos (sutiles)
    this.eventSounds = new EventSounds(this); // venta, campanita de clientes, muebles, charcos y moscas, reloj, cajas

    // Partida guardada: se carga al final, con todo creado.
    this.save = new SaveGame(this);
    this.loadedSave = this.save.load();
    this.priceTags.refreshAll(); // las etiquetas dependen de qué secciones tienen producto
    if (!this.loadedSave) this.wallet.money = Progress.starterBudget(); // partida nueva: dinero exacto para abrir
    this.progress._changed(); // esconde los aparatos que aún no compras

    this.timer = new THREE.Timer();
    this.timer.connect(document); // ignora el tiempo con la pestaña oculta
    this._onResize = this._onResize.bind(this);
    this._tick = this._tick.bind(this);
  }

  /**
   * Etapa 20: pone un mueble nuevo en la tienda (comprado en MueblesYa) y avisa a todos los sistemas
   * que leen la lista de muebles (inventario, etiquetas de precio, clientes, mapa, reponer).
   */
  addFurniture(def) {
    if (!this.furniture.place(def)) return false;
    this.inventory.addFurniture(def.id);
    this.priceTags._build(def.id);
    this.customers.refreshLayout();
    this.stockInput?.invalidate();
    this.events.emit('furniture:added', { id: def.id });
    return true;
  }

  removeFurniture(id) {
    this.inventory.removeFurniture(id);
    this.furniture.remove(id);
    this.priceTags.byFurniture.delete(id);
    this.customers.refreshLayout();
    this.stockInput?.invalidate();
    this.events.emit('furniture:removed', { id });
  }

  start() {
    window.addEventListener('resize', this._onResize);
    this.views.switchTo('market', { instant: true });
    this.hud.tutorial.maybeStart(); // primera vez: tutorial guiado
    // setAnimationLoop se pausa solo cuando la pestaña está oculta.
    this.renderer.setAnimationLoop(this._tick);
  }

  _tick(timestamp) {
    this.timer.update(timestamp);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    this.screenTransition.update(dt);
    this.dayCycle.update(dt);
    if (this.dayCycle.isOpen) this.reputation.tick(dt * this.dayCycle.speed * DAY_CONFIG.gameMinutesPerSecond);
    this.customers.update(dt);
    this.cameraRig.update(dt);
    this.store.update(dt);
    this.views.update(dt);
    this.checkout.update(dt);
    this.trash.update(dt);
    this.restockMode.update(dt);
    this.computer.update(dt);
    this.cinematics.update(dt);
    this.furniture.updateWalls(this.store.walls); // Etapa 21.2: lo colgado en una pared bajada se esconde
    this.music.update(dt);
    this.sounds.update(dt);
    this.notebookProp.update(dt);
    this.supplier.update(dt);
    this.openSign.update(dt);
    this.vendor.update(dt);
    this.rep.update(dt);
    this.prota.update(dt);
    this.truck.update(dt);
    this.clearView.update();
    this.trashPick.update(dt);
    this.cleanRun.update(dt);
    this.radio.update(dt);
    this.bins.update(dt);
    this.windows.update();
    this.specials.update(dt);
    this.weather.update(dt);
    this.visitors.update(dt);
    this.staff.update(dt);
    this.pets.update(dt);
    this.arcades.update(dt);
    this.deliveryPhone.update(dt);
    this.eventSounds.update(dt);
    this.world.update(dt);
    this.pixelArt.render(this.world.scene, this.cameraRig.camera);
    this.screenTransition.render(this.renderer);
    this.hud.update(dt);
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.pixelArt.resize(w, h);
    this.cameraRig.resize(w / h);
    this.screenTransition.resize(w, h);
  }
}
