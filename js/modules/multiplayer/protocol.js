// Binary presence protocol, version 1. Little-endian.
// Duplicated from the multiplayer server. The HELLO vector below is the contract:
// 010103416461010764656661756c7410303132333435363738396162636465660000c03f0000204000006040

export const VERSION = 1;

export const TYPE_HELLO = 1;
export const TYPE_STATE = 2;
export const TYPE_WELCOME = 3;
export const TYPE_PLAYER_JOINED = 4;
export const TYPE_PLAYER_LEFT = 5;
export const TYPE_SNAPSHOT = 6;

export const MAX_NICKNAME_CHARS = 24;
export const MAX_NICKNAME_BYTES = 96;
export const MAX_COORD = 5_000_000;
export const MAX_PLAYERS_PER_ROOM = 64;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export function isValidNickname(nickname) {
  if (typeof nickname !== 'string') return false;
  const chars = Array.from(nickname);
  if (chars.length < 1 || chars.length > MAX_NICKNAME_CHARS) return false;
  for (const char of chars) {
    const code = char.codePointAt(0);
    if (code < 32 || code === 127) return false;
  }
  return textEncoder.encode(nickname).length <= MAX_NICKNAME_BYTES;
}

export function isValidPosition(x, y, z) {
  return isValidCoord(x) && isValidCoord(y) && isValidCoord(z);
}

function isValidCoord(value) {
  return typeof value === 'number'
    && Number.isFinite(value)
    && Math.abs(value) <= MAX_COORD;
}

function writeHeader(view, type) {
  view.setUint8(0, VERSION);
  view.setUint8(1, type);
}

export function encodeHello({ nickname, guide, universe, realmId, x, y, z }) {
  const nickBytes = textEncoder.encode(nickname);
  const universeBytes = textEncoder.encode(universe);
  const realmBytes = textEncoder.encode(realmId);
  const length = 2 + 1 + nickBytes.length + 1 + 1 + universeBytes.length + 1 + realmBytes.length + 12;
  const buffer = new ArrayBuffer(length);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);
  let offset = 2;
  writeHeader(view, TYPE_HELLO);
  out[offset++] = nickBytes.length;
  out.set(nickBytes, offset);
  offset += nickBytes.length;
  out[offset++] = guide ? 1 : 0;
  out[offset++] = universeBytes.length;
  out.set(universeBytes, offset);
  offset += universeBytes.length;
  out[offset++] = realmBytes.length;
  out.set(realmBytes, offset);
  offset += realmBytes.length;
  view.setFloat32(offset, x, true);
  view.setFloat32(offset + 4, y, true);
  view.setFloat32(offset + 8, z, true);
  return buffer;
}

export function encodeState({ x, y, z }) {
  const buffer = new ArrayBuffer(14);
  const view = new DataView(buffer);
  writeHeader(view, TYPE_STATE);
  view.setFloat32(2, x, true);
  view.setFloat32(6, y, true);
  view.setFloat32(10, z, true);
  return buffer;
}

export function decodeServerMessage(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 2) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint8(0) !== VERSION) return null;
  const type = view.getUint8(1);
  if (type === TYPE_WELCOME) return decodeWelcome(bytes, view);
  if (type === TYPE_PLAYER_JOINED) return decodeJoined(bytes, view);
  if (type === TYPE_PLAYER_LEFT) return decodeLeft(bytes, view);
  if (type === TYPE_SNAPSHOT) return decodeSnapshot(bytes, view);
  return null;
}

function decodeWelcome(bytes, view) {
  if (bytes.byteLength !== 4) return null;
  return { type: TYPE_WELCOME, id: view.getUint16(2, true) };
}

function decodeLeft(bytes, view) {
  if (bytes.byteLength !== 4) return null;
  return { type: TYPE_PLAYER_LEFT, id: view.getUint16(2, true) };
}

function decodeJoined(bytes, view) {
  if (bytes.byteLength < 6) return null;
  const id = view.getUint16(2, true);
  const guideByte = view.getUint8(4);
  if (guideByte !== 0 && guideByte !== 1) return null;
  const nickLength = view.getUint8(5);
  if (nickLength < 1 || nickLength > MAX_NICKNAME_BYTES) return null;
  if (6 + nickLength + 12 !== bytes.byteLength) return null;
  let nickname;
  try {
    nickname = textDecoder.decode(bytes.subarray(6, 6 + nickLength));
  } catch {
    return null;
  }
  if (!isValidNickname(nickname)) return null;
  const offset = 6 + nickLength;
  const x = view.getFloat32(offset, true);
  const y = view.getFloat32(offset + 4, true);
  const z = view.getFloat32(offset + 8, true);
  if (!isValidPosition(x, y, z)) return null;
  return {
    type: TYPE_PLAYER_JOINED,
    id,
    guide: guideByte === 1,
    nickname,
    x,
    y,
    z,
  };
}

function decodeSnapshot(bytes, view) {
  if (bytes.byteLength < 4) return null;
  const count = view.getUint16(2, true);
  if (count > MAX_PLAYERS_PER_ROOM) return null;
  if (bytes.byteLength !== 4 + count * 14) return null;
  const players = [];
  let offset = 4;
  for (let i = 0; i < count; i++) {
    const id = view.getUint16(offset, true);
    const x = view.getFloat32(offset + 2, true);
    const y = view.getFloat32(offset + 6, true);
    const z = view.getFloat32(offset + 10, true);
    if (!isValidPosition(x, y, z)) return null;
    players.push({ id, x, y, z });
    offset += 14;
  }
  return { type: TYPE_SNAPSHOT, players };
}
