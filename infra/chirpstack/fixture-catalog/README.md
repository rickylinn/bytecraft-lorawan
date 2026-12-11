# Fixture device catalog (tests and demo only)

A small, fictional vendor/device/profile catalog in the format of ChirpStack's
`import-device-profiles` command (v4.20.2,
[`cmd/import_device_profiles.rs`](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/cmd/import_device_profiles.rs)).
ChirpStack has no API to create catalog vendors or devices, so the disposable
test stack and the local demo import this directory with ChirpStack's own CLI
(`infra/scripts/import-fixture-catalog.sh`). ByteCraft never writes to the
ChirpStack database. The vendor, devices and codec are invented for testing and
describe no real product. Production deployments do not load it (ADR 051).
