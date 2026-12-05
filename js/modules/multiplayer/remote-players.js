import {
  CanvasTexture,
  DodecahedronGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';

import { MultiplayerClient } from './multiplayer-client.js';

// World units. The guided-tour probe is a 1000-unit cube; these stay easy to retune on a headset.
const SPHERE_RADIUS = 100;
const SPHERE_OPACITY = 0.15;
const CORE_SCALE = 0.2;
const COLOR_GUIDE = 0xff2a2a;
const COLOR_PLAYER = 0x3d7eff;
const PULSE_AMPLITUDE = 0.08;
const PULSE_SPEED = 2;
const CORE_SCALE_MIN = 1;
const CORE_SCALE_MAX = 1.5;
const CORE_PULSE_SPEED = 2.0;
const LERP_WINDOW_SECONDS = 0.1;
const LABEL_WIDTH = 4200;
const LABEL_HEIGHT = 1050;
const LABEL_GAP = 900;
const LABEL_MAX_DISTANCE = 20000;
const LABEL_MAX_DISTANCE_SQ = LABEL_MAX_DISTANCE * LABEL_MAX_DISTANCE;

export class RemotePlayers {

  constructor(world3d, options) {
    this.world3d = world3d;
    this.players = new Map();
    this.time = 0;
    this.geometry = new DodecahedronGeometry(SPHERE_RADIUS);
    this.edgesGeometry = new EdgesGeometry(this.geometry);
    this.coreGeometry = new SphereGeometry(SPHERE_RADIUS * CORE_SCALE, 64, 48);
    this.coreMaterial = makeCoreMaterial();
    this.materials = {
      player: new MeshBasicMaterial({
        color: COLOR_PLAYER,
        transparent: true,
        opacity: SPHERE_OPACITY,
        depthWrite: false,
        side: DoubleSide,
      }),
      guide: new MeshBasicMaterial({
        color: COLOR_GUIDE,
        transparent: true,
        opacity: SPHERE_OPACITY,
        depthWrite: false,
        side: DoubleSide,
      }),
    };
    this.edgeMaterials = {
      player: new LineBasicMaterial({ color: COLOR_PLAYER }),
      guide: new LineBasicMaterial({ color: COLOR_GUIDE }),
    };
    this.client = new MultiplayerClient({
      ...options,
      onJoined: (player) => this.addPlayer(player),
      onLeft: (id) => this.removePlayer(id),
      onSnapshot: (players, selfId) => this.applySnapshot(players, selfId),
      onReset: () => this.clear(),
    });
  }

  start() {
    this.client.start();
  }

  update(delta) {
    this.time += delta;
    const scale = 1 + PULSE_AMPLITUDE * Math.sin(this.time * PULSE_SPEED);
    const coreWave = 0.5 - 0.5 * Math.cos(this.time * CORE_PULSE_SPEED);
    const coreScale = CORE_SCALE_MIN + (CORE_SCALE_MAX - CORE_SCALE_MIN) * coreWave;
    const alpha = Math.min(1, delta / LERP_WINDOW_SECONDS);
    const cameraPosition = this.world3d && this.world3d.camera && this.world3d.camera.parent
      ? this.world3d.camera.parent.position
      : null;
    for (const player of this.players.values()) {
      player.group.position.lerp(player.target, alpha);
      player.body.scale.setScalar(scale);
      player.core.scale.setScalar(coreScale);
      if (cameraPosition) {
        player.label.visible = player.group.position.distanceToSquared(cameraPosition) < LABEL_MAX_DISTANCE_SQ;
      }
    }
    if (this.world3d && this.world3d.immersionModeActivated && this.world3d.camera) {
      const position = this.world3d.camera.parent.position;
      this.client.notePosition(position.x, position.y, position.z);
    }
  }

  addPlayer(player) {
    if (!this.world3d) return;
    if (player.id === this.client.selfId) return;
    const existing = this.players.get(player.id);
    if (existing) {
      existing.target.set(player.x, player.y, player.z);
      return;
    }
    const group = new Group();
    const body = new Mesh(
      this.geometry,
      player.guide ? this.materials.guide : this.materials.player
    );
    const edges = new LineSegments(
      this.edgesGeometry,
      player.guide ? this.edgeMaterials.guide : this.edgeMaterials.player
    );
    const core = new Mesh(this.coreGeometry, this.coreMaterial);
    body.add(edges);
    body.add(core);
    const label = makeLabel(player.nickname.toUpperCase());
    group.add(body);
    group.add(label);
    group.position.set(player.x, player.y, player.z);
    this.world3d.scene.add(group);
    this.players.set(player.id, {
      group,
      body,
      core,
      label,
      target: new Vector3(player.x, player.y, player.z),
    });
  }

  applySnapshot(players, selfId) {
    for (const player of players) {
      if (player.id === selfId) continue;
      const existing = this.players.get(player.id);
      if (!existing) continue;
      existing.target.set(player.x, player.y, player.z);
    }
  }

  removePlayer(id) {
    const player = this.players.get(id);
    if (!player) return;
    this.players.delete(id);
    if (this.world3d) this.world3d.scene.remove(player.group);
    disposeLabel(player.label);
  }

  clear() {
    for (const id of [...this.players.keys()]) {
      this.removePlayer(id);
    }
  }

  dispose() {
    this.client.stop();
    this.clear();
    this.geometry.dispose();
    this.edgesGeometry.dispose();
    this.coreGeometry.dispose();
    this.coreMaterial.dispose();
    this.materials.player.dispose();
    this.materials.guide.dispose();
    this.edgeMaterials.player.dispose();
    this.edgeMaterials.guide.dispose();
    this.world3d = null;
  }

}

function makeCoreMaterial() {
  return new ShaderMaterial({
    transparent: false,
    depthWrite: true,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vWorldPosition;

      vec3 iridescence(float angle) {
        return 0.5 + 0.5 * cos(6.2831853 * (vec3(angle) + vec3(0.0, 0.33, 0.67)));
      }

      void main() {
        vec3 normal = normalize(vNormal);
        vec3 viewDir = normalize(cameraPosition - vWorldPosition);
        float facing = clamp(dot(normal, viewDir), 0.0, 1.0);
        float fresnel = pow(1.0 - facing, 2.2);
        vec3 rainbow = iridescence(facing * 1.35 + fresnel * 0.65);
        vec3 color = mix(vec3(1.0), rainbow, 0.22 + 0.55 * fresnel);
        vec3 lightDir = normalize(vec3(0.35, 0.85, 0.4));
        float spec = pow(max(dot(normal, normalize(lightDir + viewDir)), 0.0), 64.0);
        color += vec3(spec) * 0.35;
        gl_FragColor = vec4(min(color, vec3(1.0)), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

function makeLabel(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  let fontSize = 35;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  do {
    context.font = `200 ${fontSize}px Roboto`;
    if (context.measureText(text).width <= 240) break;
    fontSize -= 4;
  } while (fontSize > 12);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#10faef';
  context.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new CanvasTexture(canvas);
  const material = new SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new Sprite(material);
  sprite.scale.set(LABEL_WIDTH, LABEL_HEIGHT, 1);
  sprite.position.y = SPHERE_RADIUS + LABEL_GAP;
  return sprite;
}

function disposeLabel(sprite) {
  const material = sprite.material;
  if (material.map) material.map.dispose();
  material.dispose();
}
