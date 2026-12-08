# Security

Bake HEX Today is a **read-only** static web UI. It never asks for a seed phrase, never connects a wallet, and never submits stake transactions.

## Reporting

Email or open a private report via the GitHub security advisory flow on the product repository when published. Do not file public issues that include private keys or seed phrases.

## Scope

- In scope: XSS in the static UI, secret leakage in the built bundle, malicious dependency supply chain in pinned versions.
- Out of scope: third-party RPC honesty, HEX contract behavior, price inputs you type yourself.
