// First 8 bytes of SHA-256(r), as 16 lowercase hex characters.
export async function realmIdFromParam(param) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(param)
  );
  const bytes = new Uint8Array(digest).subarray(0, 8);
  let realmId = '';
  for (const byte of bytes) {
    realmId += byte.toString(16).padStart(2, '0');
  }
  return realmId;
}
