import * as THREE from "three";
import Stats from "three/addons/libs/stats.module.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { Audio, AudioListener, AudioLoader } from "three";

let camera, scene, renderer, stats;
let player, enemy, mixer, enemyMixer;
let idleAction, walkAction, punchAction, kickAction, jumpAction, activeAction;
let enemyIdle, enemyWalk, enemyPunch, enemyActive;
let listener, bgMusic, victorySound, gameOverSound;

let isPerforming = false;
let gameEnded = false;
const keys = {};
const clock = new THREE.Clock();

init();

function init() {
  const container = document.createElement("div");
  document.body.appendChild(container);

  // Cámara
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 2000);
  camera.position.set(0, 180, 350);

  // Escena
  scene = new THREE.Scene();

  // Luces
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 5);
  hemiLight.position.set(0, 200, 0);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 3.5);
  dirLight.position.set(100, 300, 100);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  scene.add(dirLight);

  // Fondo HDR
  new RGBELoader().load("models/rgbe/ring.hdr", (texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = texture;
    scene.environment = texture;
  });

  // Renderizador
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMappingExposure = 1.3;
  renderer.setAnimationLoop(animate);
  container.appendChild(renderer.domElement);

  // Controles
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 100, 0);
  controls.update();

  // Estadísticas
  stats = new Stats();
  container.appendChild(stats.dom);

  // 🔊 AUDIO
  listener = new AudioListener();
  camera.add(listener);
  const audioLoader = new AudioLoader();

  // Música ambiente
  bgMusic = new Audio(listener);
  audioLoader.load("models/rgbe/pelea.mp3", (buffer) => {
    bgMusic.setBuffer(buffer);
    bgMusic.setLoop(true);
    bgMusic.setVolume(0.4);
    bgMusic.play();
  });

  // Sonido de victoria
  victorySound = new Audio(listener);
  audioLoader.load("models/rgbe/ganar.mp3", (buffer) => {
    victorySound.setBuffer(buffer);
    victorySound.setLoop(false);
    victorySound.setVolume(1.0);
  });

  // Sonido de derrota
  gameOverSound = new Audio(listener);
  audioLoader.load("models/rgbe/perder.mp3", (buffer) => {
    gameOverSound.setBuffer(buffer);
    gameOverSound.setLoop(false);
    gameOverSound.setVolume(1.0);
  });

  // Cargar modelos
  const loader = new FBXLoader();

  // 🧍‍♂️ JUGADOR
  loader.load("models/fbx/parado.fbx", (object) => {
    player = object;
    player.scale.set(1, 1, 1);
    player.position.set(0, -130, 0);

    player.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    scene.add(player);
    mixer = new THREE.AnimationMixer(player);
    idleAction = mixer.clipAction(object.animations[0]);
    idleAction.play();
    activeAction = idleAction;

    // Cargar animaciones jugador
    loader.load("models/fbx/caminar.fbx", (walk) => {
      const clip = cleanTracks(walk.animations[0]);
      walkAction = mixer.clipAction(clip);
    });
    loader.load("models/fbx/1.fbx", (obj) => {
      const clip = cleanTracks(obj.animations[0]);
      punchAction = mixer.clipAction(clip);
    });
    loader.load("models/fbx/5.fbx", (obj) => {
      const clip = cleanTracks(obj.animations[0]);
      kickAction = mixer.clipAction(clip);
    });
    loader.load("models/fbx/4.fbx", (obj) => {
      const clip = cleanTracks(obj.animations[0]);
      jumpAction = mixer.clipAction(clip);
    });
  });

  // 🤖 ENEMIGO
  loader.load("models/fbx/enemigo.fbx", (obj) => {
    enemy = obj;
    enemy.scale.set(1, 1, 1);
    enemy.position.set(0, -130, -200);
    enemy.rotation.y = Math.PI;

    enemy.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    scene.add(enemy);
    enemyMixer = new THREE.AnimationMixer(enemy);
    enemyIdle = enemyMixer.clipAction(obj.animations[0]);
    enemyIdle.play();
    enemyActive = enemyIdle;
  });

  // Eventos teclado
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);
  window.addEventListener("resize", onWindowResize);
}

function cleanTracks(clip) {
  const c = clip.clone();
  c.tracks = c.tracks.filter((t) => !t.name.endsWith(".position"));
  return c;
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function fadeToAction(newAction, duration = 0.3) {
  if (activeAction === newAction) return;
  newAction.reset().fadeIn(duration).play();
  if (activeAction) activeAction.fadeOut(duration);
  activeAction = newAction;
}

function reproducirUnicaAnimacion(action) {
  if (!action || isPerforming || gameEnded) return;
  isPerforming = true;

  fadeToAction(action, 0.3);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.reset().play();

  mixer.removeEventListener("finished");
  mixer.addEventListener("finished", (event) => {
    if (event.action === action) {
      fadeToAction(idleAction, 0.3);
      isPerforming = false;
    }
  });
}

function onKeyDown(e) {
  const key = e.key.toLowerCase();
  keys[key] = true;
  if (isPerforming || gameEnded) return;

  switch (key) {
    case "1": reproducirUnicaAnimacion(punchAction); break;
    case "2": reproducirUnicaAnimacion(kickAction); break;
    case "3": reproducirUnicaAnimacion(jumpAction); break;
  }
}

function onKeyUp(e) {
  keys[e.key.toLowerCase()] = false;
}

function handleMovement(delta) {
  if (!player || isPerforming || gameEnded) return;

  const moveSpeed = 3;
  const rotationSpeed = 2.0;
  let moving = false;

  if (keys["w"] || keys["arrowup"]) {
    player.translateZ(moveSpeed * delta * 60);
    moving = true;
  }
  if (keys["s"] || keys["arrowdown"]) {
    player.translateZ(-moveSpeed * delta * 60);
    moving = true;
  }
  if (keys["a"] || keys["arrowleft"]) {
    player.rotation.y += rotationSpeed * delta;
  }
  if (keys["d"] || keys["arrowright"]) {
    player.rotation.y -= rotationSpeed * delta;
  }

  if (moving && activeAction !== walkAction) fadeToAction(walkAction);
  else if (!moving && activeAction !== idleAction) fadeToAction(idleAction);
}

function handleEnemyAI(delta) {
  if (!enemy || !player || gameEnded) return;

  const moveSpeed = 1.5;
  const direction = new THREE.Vector3();
  direction.subVectors(player.position, enemy.position).normalize();
  enemy.position.addScaledVector(direction, moveSpeed * delta * 60);

  const targetRotation = Math.atan2(player.position.x - enemy.position.x, player.position.z - enemy.position.z);
  enemy.rotation.y = targetRotation;

  // Animación básica de caminar enemigo
  if (enemyActive !== enemyIdle) {
    enemyIdle.play();
    enemyActive = enemyIdle;
  }

  // Ataques aleatorios
  if (Math.random() < 0.005) {
    enemyPunch = enemyMixer.clipAction(cleanTracks(enemy.animations[0]));
    enemyPunch.setLoop(THREE.LoopOnce, 1);
    enemyPunch.clampWhenFinished = true;
    enemyPunch.play();
  }
}

function checkCollision() {
  if (!player || !enemy || gameEnded) return;

  const playerBox = new THREE.Box3().setFromObject(player);
  const enemyBox = new THREE.Box3().setFromObject(enemy);

  if (playerBox.intersectsBox(enemyBox)) {
    if (isPerforming) {
      showMessage("🏆 ¡GANASTE!");
      victorySound.play();
    } else {
      showMessage("💀 GAME OVER");
      gameOverSound.play();
    }
    gameEnded = true;
    setTimeout(resetGame, 4000);
  }
}

function showMessage(text) {
  const msg = document.createElement("div");
  msg.textContent = text;
  msg.style.position = "absolute";
  msg.style.top = "40%";
  msg.style.left = "50%";
  msg.style.transform = "translate(-50%, -50%)";
  msg.style.fontSize = "4rem";
  msg.style.color = "white";
  msg.style.textShadow = "0 0 10px black, 0 0 20px red";
  msg.style.zIndex = 2000;
  document.body.appendChild(msg);
  setTimeout(() => msg.remove(), 3500);
}

function resetGame() {
  if (!player || !enemy) return;
  player.position.set(0, -130, 0);
  player.rotation.y = 0;
  enemy.position.set(0, -130, -200);
  enemy.rotation.y = Math.PI;
  fadeToAction(idleAction, 0.3);
  gameEnded = false;
}

function animate() {
  const delta = clock.getDelta();
  if (mixer) mixer.update(delta);
  if (enemyMixer) enemyMixer.update(delta);

  handleMovement(delta);
  handleEnemyAI(delta);
  checkCollision();

  renderer.render(scene, camera);
  stats.update();
}
