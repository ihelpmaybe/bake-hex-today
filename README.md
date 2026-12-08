# Bake HEX Today

Read-only HEX stake viewer and rough test-stake planner for Ethereum and PulseChain.

Sister: [HSI Today](https://github.com/ihelpmaybe/hsi-today). Shared kit: [bake-family-kit](https://github.com/ihelpmaybe/bake-family-kit).

## Clone (siblings)

```bash
git clone https://github.com/ihelpmaybe/bake-family-kit.git
git clone https://github.com/ihelpmaybe/bake-hex-today.git
git clone https://github.com/ihelpmaybe/hsi-today.git
cd bake-hex-today && npm install
```

## Run

```bash
npm install
npm run dev
```

Smoke (Pulse RPC):

```bash
npm run smoke
```

Build:

```bash
npm run build
```

## Features

- Account overview with year / month / projected / stakes boards
- Multi-address bags, owner chips, ending-soon filter, USD combine + optional max price
- Test stake estimate and restake-principal modeler
- Deep link `#/account/0x…` and `#/create-test-stakes`

## Honest model

- Public RPC reads via viem — no wallet connect, no stake writes.
- Income/share estimates are rough 3.69% proxies, not HEX daily payout data or quotes.
- Not financial advice.

## Docs

- `SECURITY.md` — reporting
- `LICENSE` — MIT
- `teach/COURSE.md` — short walkthrough
