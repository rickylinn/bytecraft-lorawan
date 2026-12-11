// Test-only LoRaWAN 1.0.x uplink encoder and Semtech UDP PUSH_DATA packet,
// used by the integration suite to give a disposable ABP device a real frame
// through the lab gateway bridge. No physical gateway or radio is involved.
// Excluded from the published build with the other integration files.
import { createCipheriv, randomBytes } from "node:crypto";

const block = 16;

function aesEcb(key: Buffer, data: Buffer) {
  const cipher = createCipheriv("aes-128-ecb", key, null);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(data), cipher.final()]);
}

function shiftLeft(input: Buffer) {
  const output = Buffer.alloc(input.length);
  for (let i = 0; i < input.length; i += 1) {
    output[i] = ((input[i]! << 1) | ((input[i + 1] ?? 0) >> 7)) & 0xff;
  }
  return output;
}

/** RFC 4493 AES-CMAC. */
export function aesCmac(key: Buffer, message: Buffer) {
  const rb = 0x87;
  const zero = aesEcb(key, Buffer.alloc(block));
  const k1 = shiftLeft(zero);
  if (zero[0]! & 0x80) k1[block - 1]! ^= rb;
  const k2 = shiftLeft(k1);
  if (k1[0]! & 0x80) k2[block - 1]! ^= rb;
  const count = Math.max(1, Math.ceil(message.length / block));
  const complete = message.length > 0 && message.length % block === 0;
  const last = Buffer.alloc(block);
  message.copy(last, 0, (count - 1) * block);
  if (!complete) last[message.length - (count - 1) * block] = 0x80;
  const subkey = complete ? k1 : k2;
  for (let i = 0; i < block; i += 1) last[i]! ^= subkey[i]!;
  let state = Buffer.alloc(block);
  for (let n = 0; n < count - 1; n += 1) {
    const chunk = message.subarray(n * block, (n + 1) * block);
    for (let i = 0; i < block; i += 1) state[i]! ^= chunk[i]!;
    state = aesEcb(key, state);
  }
  for (let i = 0; i < block; i += 1) state[i]! ^= last[i]!;
  return aesEcb(key, state);
}

const littleEndian = (hex: string) => Buffer.from(hex, "hex").reverse();

/** LoRaWAN 1.0.x unconfirmed data up with an encrypted FRMPayload. */
export function unconfirmedUplink(input: {
  devAddr: string;
  fCnt: number;
  fPort: number;
  payload: Buffer;
  appSKey: string;
  nwkSKey: string;
}) {
  const devAddr = littleEndian(input.devAddr);
  const fCnt = Buffer.alloc(4);
  fCnt.writeUInt32LE(input.fCnt);
  // FRMPayload encryption (uplink direction 0).
  const encrypted = Buffer.alloc(input.payload.length);
  for (let i = 0; i < input.payload.length; i += block) {
    const a = Buffer.concat([
      Buffer.from([0x01, 0, 0, 0, 0, 0x00]),
      devAddr,
      fCnt,
      Buffer.from([0x00, i / block + 1]),
    ]);
    const s = aesEcb(Buffer.from(input.appSKey, "hex"), a);
    for (let j = 0; j < block && i + j < input.payload.length; j += 1) {
      encrypted[i + j] = input.payload[i + j]! ^ s[j]!;
    }
  }
  const message = Buffer.concat([
    Buffer.from([0x40]), // MHDR: unconfirmed data up, LoRaWAN R1
    devAddr,
    Buffer.from([0x00]), // FCtrl
    fCnt.subarray(0, 2),
    Buffer.from([input.fPort]),
    encrypted,
  ]);
  const b0 = Buffer.concat([
    Buffer.from([0x49, 0, 0, 0, 0, 0x00]),
    devAddr,
    fCnt,
    Buffer.from([0x00, message.length]),
  ]);
  const mic = aesCmac(
    Buffer.from(input.nwkSKey, "hex"),
    Buffer.concat([b0, message]),
  ).subarray(0, 4);
  return Buffer.concat([message, mic]);
}

/** Semtech UDP protocol v2 PUSH_DATA with one EU868 SF7 rxpk. */
export function pushData(gatewayId: string, phyPayload: Buffer) {
  const rxpk = {
    tmst: Math.floor(Date.now() * 1000) % 2 ** 32,
    chan: 0,
    rfch: 0,
    freq: 868.1,
    stat: 1,
    modu: "LORA",
    datr: "SF7BW125",
    codr: "4/5",
    rssi: -57,
    lsnr: 9.5,
    size: phyPayload.length,
    data: phyPayload.toString("base64"),
  };
  return Buffer.concat([
    Buffer.from([0x02]),
    randomBytes(2),
    Buffer.from([0x00]),
    Buffer.from(gatewayId, "hex"),
    Buffer.from(JSON.stringify({ rxpk: [rxpk] })),
  ]);
}
