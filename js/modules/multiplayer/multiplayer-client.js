import {
  encodeHello,
  encodeState,
  decodeServerMessage,
  isValidPosition,
  TYPE_WELCOME,
  TYPE_PLAYER_JOINED,
  TYPE_PLAYER_LEFT,
  TYPE_SNAPSHOT,
} from './protocol.js';

const SEND_INTERVAL_MS = 50;
const MOVE_THRESHOLD = 50;
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 10000;

export class MultiplayerClient {

  constructor({ url, universe, realmId, nickname, guide, onJoined, onLeft, onSnapshot, onReset }) {
    this.url = url;
    this.universe = universe;
    this.realmId = realmId;
    this.nickname = nickname;
    this.guide = guide;
    this.onJoined = onJoined;
    this.onLeft = onLeft;
    this.onSnapshot = onSnapshot;
    this.onReset = onReset;

    this.ws = null;
    this.running = false;
    this.helloSent = false;
    this.welcomed = false;
    this.selfId = 0;
    this.position = null;
    this.lastSentAt = 0;
    this.lastSent = null;
    this.attempt = 0;
    this.timer = null;
  }

  start() {
    this.running = true;
    this.connect();
  }

  stop() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    ws.close();
  }

  /*
   * Called from the render loop once the dataship has left the far-away pose.
   * The first sample is carried by HELLO. Later samples are STATE, at most
   * 20 times per second, and only after a real move.
   */
  notePosition(x, y, z) {
    if (!isValidPosition(x, y, z)) return;
    this.position = { x, y, z };
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (!this.helloSent) {
      this.sendHello();
      return;
    }
    if (!this.welcomed) return;
    const now = performance.now();
    if (now - this.lastSentAt < SEND_INTERVAL_MS) return;
    if (this.lastSent && distanceSquared(this.lastSent, this.position) < MOVE_THRESHOLD * MOVE_THRESHOLD) {
      return;
    }
    this.sendState();
  }

  connect() {
    if (!this.running) return;
    let ws;
    try {
      ws = new WebSocket(this.url);
    } catch (e) {
      console.log(e);
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      if (this.position) this.sendHello();
    };
    ws.onmessage = (event) => {
      this.handleMessage(event.data);
    };
    ws.onclose = () => {
      this.handleClose();
    };
    ws.onerror = () => {};
  }

  sendHello() {
    const { x, y, z } = this.position;
    this.ws.send(encodeHello({
      nickname: this.nickname,
      guide: this.guide,
      universe: this.universe,
      realmId: this.realmId,
      x,
      y,
      z,
    }));
    this.helloSent = true;
    this.lastSent = { x, y, z };
    this.lastSentAt = performance.now();
  }

  sendState() {
    const { x, y, z } = this.position;
    this.ws.send(encodeState({ x, y, z }));
    this.lastSent = { x, y, z };
    this.lastSentAt = performance.now();
  }

  handleMessage(data) {
    const message = decodeServerMessage(data);
    if (!message) return;
    if (message.type === TYPE_WELCOME) {
      this.selfId = message.id;
      this.welcomed = true;
      this.attempt = 0;
      return;
    }
    if (message.id === this.selfId && message.type !== TYPE_SNAPSHOT) return;
    if (message.type === TYPE_PLAYER_JOINED) {
      if (message.id === this.selfId) return;
      this.onJoined(message);
      return;
    }
    if (message.type === TYPE_PLAYER_LEFT) {
      if (message.id === this.selfId) return;
      this.onLeft(message.id);
      return;
    }
    if (message.type === TYPE_SNAPSHOT) {
      this.onSnapshot(message.players, this.selfId);
    }
  }

  handleClose() {
    const ws = this.ws;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
    }
    this.helloSent = false;
    this.welcomed = false;
    this.selfId = 0;
    this.ws = null;
    if (this.onReset) this.onReset();
    this.scheduleReconnect();
  }

  scheduleReconnect() {
    if (!this.running || this.timer) return;
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * (2 ** this.attempt));
    this.attempt = Math.min(this.attempt + 1, 4);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, delay);
  }

}

function distanceSquared(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}
