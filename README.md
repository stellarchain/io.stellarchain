# StellarChain

A read-only explorer for Stellar and a research workspace for Soroban. Watch
ledgers close, follow a transaction through its operations, and inspect deployed
contract code from the same workspace. It never signs or submits a transaction;
the only thing it writes is an off-chain alert rule you ask for.

[Open the Explorer](https://stellarchain.io) · [Quick start](#quick-start) · [Documentation](docs/README.md)

[![StellarChain Mainnet overview with live ledgers, throughput, success rate, and fees](docs/screenshots/overview.webp)](https://stellarchain.io)

## Explore

| Start with | Follow the evidence |
| --- | --- |
| [Ledgers and transactions](https://stellarchain.io/ledgers) | Follow closes, inspect exact fees and operation results, and download evidence for a record. |
| [Accounts](https://stellarchain.io/accounts) and [assets](https://stellarchain.io/assets) | Read balances, trustlines, issuer-specific asset records, and observed account flows. |
| [Markets](https://stellarchain.io/markets) and [analytics](https://stellarchain.io/analytics) | Compare Stellar DEX pairs, inspect order books, and explore network metrics or XLM price history. |
| [Soroban contracts](https://stellarchain.io/contracts) and [tools](https://stellarchain.io/tools) | Inspect deployed WASM, explore experimental Rust reconstructions, decode XDR, and verify evidence. |

Press **Cmd/Ctrl+K** or **/** to search by address, ledger sequence, transaction
hash, asset code, or directory label. The network menu switches between Mainnet,
Testnet, and Futurenet. Watchlists and labels are stored on the current network's
origin in your browser.

## See the explorer

### Transaction failures

A recorded Mainnet failure in a preview build. "Why it failed" leads the board:
the first failure in plain English, its exact result code and what to change
before signing again, then each operation's recorded result, beside the fee
that was charged even though the operations rolled back.

![Failed Mainnet transaction led by a “Why it failed” panel with the reason, result code, fix and both operation results, beside the failed result, the charged fee and the rolled-back lifecycle](docs/screenshots/transaction-failure.webp)

### XLM price history

Choose a quote, time window, and candle interval. Orion supplies the observed
prices and coverage for each view.

[![Thirty days of daily XLM/USD candles with price, interval, and quote controls](docs/screenshots/xlm-analytics.webp)](https://stellarchain.io/analytics?section=prices&price_range=30&price_interval=1d)

<details>
<summary>Mobile overview in dark mode</summary>

<img src="docs/screenshots/mobile-overview.webp" alt="Dark mobile Mainnet view with a live ledger chart, throughput, and bottom navigation" width="390">

</details>

## Quick start

Use [Node.js 24](.nvmrc), then run:

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Public chain reads need no API key.
For production, run `npm run build` followed by `npm start`. See the
[environment example](.env.example) and the
[Cloudflare deployment guide](docs/CLOUDFLARE-DEPLOYMENT.md) to configure a
specific network.

## Documentation

- [Documentation index](docs/README.md) and [Explorer capabilities](docs/product/EXPLORER.md)
- [Architecture](docs/ARCHITECTURE.md) and [ownership map](docs/architecture/MAP.md)
- [Evidence workflows](docs/EVIDENCE-WORKFLOWS.md) and [decompiler verification](docs/CONTRACT-DECOMPILATION.md)
- [Contributing](docs/CONTRIBUTING.md), [changelog](docs/CHANGELOG.md), and [security policy](docs/SECURITY.md)

## License

Original StellarChain code and documentation are available under the
[Apache License 2.0](LICENSE). Third-party code and assets retain their own
terms and notices. Purchased Panora source, assets, and adaptations are governed
by the UI8 purchase terms, including vendored material in `src/registry/antuikit`
and `src/motion`. Confirm redistribution rights before publishing that material.
See the [shipped decompiler notices](public/decompiler/THIRD-PARTY-NOTICES.txt).
