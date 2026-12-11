// The lab uplink fixture must compute MICs exactly (RFC 4493 vectors).
import { expect, test } from "vitest";
import { aesCmac, pushData, unconfirmedUplink } from "./uplink.js";

const key = Buffer.from("2b7e151628aed2a6abf7158809cf4f3c", "hex");

test("AES-CMAC matches the RFC 4493 vectors", () => {
  const vectors: [string, string][] = [
    ["", "bb1d6929e95937287fa37d129b756746"],
    ["6bc1bee22e409f96e93d7e117393172a", "070a16b46b4d4144f79bdd9dd04a287c"],
    [
      "6bc1bee22e409f96e93d7e117393172aae2d8a571e03ac9c9eb76fac45af8e5130c81c46a35ce411",
      "dfa66747de9ae63030ca32611497c827",
    ],
  ];
  for (const [message, mac] of vectors) {
    expect(aesCmac(key, Buffer.from(message, "hex")).toString("hex")).toBe(mac);
  }
});

test("the uplink and PUSH_DATA framing follow LoRaWAN 1.0 and Semtech UDP v2", () => {
  const frame = unconfirmedUplink({
    devAddr: "01020304",
    fCnt: 1,
    fPort: 2,
    payload: Buffer.from([21]),
    appSKey: "00".repeat(16),
    nwkSKey: "00".repeat(16),
  });
  // MHDR, DevAddr (LE), FCtrl, FCnt (LE), FPort, 1-byte FRMPayload, MIC.
  expect(frame).toHaveLength(1 + 4 + 1 + 2 + 1 + 1 + 4);
  expect(frame.subarray(0, 9).toString("hex")).toBe("400403020100010002");
  const packet = pushData("aa555a0000000101", frame);
  expect(packet[0]).toBe(2);
  expect(packet[3]).toBe(0);
  expect(packet.subarray(4, 12).toString("hex")).toBe("aa555a0000000101");
  const body = JSON.parse(packet.subarray(12).toString()) as {
    rxpk: { data: string; size: number }[];
  };
  expect(Buffer.from(body.rxpk[0]!.data, "base64")).toEqual(frame);
  expect(body.rxpk[0]!.size).toBe(frame.length);
});
