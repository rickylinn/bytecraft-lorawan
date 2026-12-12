Both region files are copied unmodified from the [approved ChirpStack v4.20.2 commit](https://github.com/chirpstack/chirpstack/tree/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/configuration); their Git blob hashes match upstream:

- `region_eu868.toml`: EU863-870.
- `region_as923.toml`: AS923-1 (923.2 and 923.4 MHz default channels, RX2 923.2 MHz). In the LoRa Alliance regional parameters (RP002-1.0.3, country table) Singapore (920–925 MHz) and Myanmar (919–924 MHz) use AS923-1.

[ChirpStack upstream license](../../../packages/chirpstack-client/proto/LICENSE-CHIRPSTACK)
