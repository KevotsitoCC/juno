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
import { INITIAL_LAYOUT } from '../data/storeLayout.js';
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
import { NotebookProp } from '../ui/NotebookProp.js';
import { SpillScrub } from '../cleaning/SpillScrub.js';
import { Music } from '../audio/Music.js';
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
    this.events.on('settings:changed', ({ key, value }) => {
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
    this.furniture.load(INITIAL_LAYOUT);
    this.world.add(this.furniture.group);

    // Etapa 4: existencias, dinero y proveedor.
    this.inventory = new Inventory({ events: this.events, furniture: this.furniture });
    this.wallet = new Wallet({ events: this.events });
    this.pricing = new Pricing({ events: this.events });
    this.priceTags = new PriceTags({ events: this.events, inventory: this.inventory, furniture: this.furniture });

    // Etapa 5: basura y reputación.
    this.trash = new Trash({ events: this.events, floorY: STORE.floorHeight });
    this.world.add(this.trash.group);
    this.reputation = new Reputation({ events: this.events, trash: this.trash });

    // El proveedor necesita la reputación: con más reputación te vende más al día.
    this.supplier = new Supplier({ events: this.events, wallet: this.wallet, inventory: this.inventory, reputation: this.reputation });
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
    this.computer = new Computer({ game: this, canvas, root: uiRoot }); // Etapa 16: pedidos, banco, estantes y plano
    this.spillScrub = new SpillScrub(this, canvas, uiRoot); // Etapa 17: tallar líquidos con el trapo
    this.notebookProp = new NotebookProp(this, canvas); // Etapa 17: libreta 3D en el mostrador
    this.cinematics = new Cinematics(this); // amanecer al empezar el día y letrero al abrir
    setSfxEnabled(this.settings.get('sfx') !== false);
    this.music = new Music({ events: this.events, settings: this.settings, views: this.views }); // Etapa 19: música y ambiente (al final: escucha los eventos de la compu)

    // Partida guardada: se carga al final, con todo creado.
    this.save = new SaveGame(this);
    this.loadedSave = this.save.load();

    this.timer = new THREE.Timer();
    this.timer.connect(document); // ignora el tiempo con la pestaña oculta
    this._onResize = this._onResize.bind(this);
    this._tick = this._tick.bind(this);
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
    this.notebookProp.update(dt);
    this.supplier.update(dt);
    this.openSign.update(dt);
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
