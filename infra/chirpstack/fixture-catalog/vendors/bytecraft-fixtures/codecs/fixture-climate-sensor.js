// Fictional codec for the fixture climate sensor. ChirpStack runs it; Bytecraft
// only stores and displays it as text and never executes it.
function decodeUplink(input) {
  var bytes = input.bytes;
  if (bytes.length < 3) {
    return { errors: ["payload too short"] };
  }
  var raw = (bytes[0] << 8) | bytes[1];
  if (raw & 0x8000) raw -= 0x10000;
  return {
    data: { temperature: raw / 100, humidity: bytes[2] / 2 },
  };
}
