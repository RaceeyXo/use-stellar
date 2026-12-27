# Payment links (SEP-7)

[SEP-7](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0007.md) defines `web+stellar:` links. A link asks a wallet to make a payment (`pay`) or to sign a transaction you built (`tx`). Shops put them behind a button or in a QR code; mobile wallets open them.

use-stellar creates, reads and verifies these links with pure functions. They need no network (except `verifyStellarUriOrigin`) and no QR dependency: pass the string to any QR library.

```ts
import {
  createPaymentUri,
  createTransactionUri,
  parseStellarUri,
  signStellarUri,
  verifyStellarUriSignature,
  verifyStellarUriOrigin,
} from "use-stellar" // React Native: "@use-stellar/react-native"; Vue and Svelte: "use-stellar/core"
```

## Create a payment link

```ts
import { Networks } from "@stellar/stellar-sdk"

const uri = createPaymentUri({
  destination: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  amount: "12.50",
  assetCode: "USDC",
  assetIssuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP",
  memo: { type: "id", value: "42" },
  message: "Order #42 — thank you!",
  networkPassphrase: Networks.TESTNET,
})
// web+stellar:pay?destination=GBBD…&amount=12.50&asset_code=USDC&…
```

| Option                     | Description                                                                                                                                                                          |
| :------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `destination`              | Required. `G…` account or `M…` muxed account.                                                                                                                                        |
| `amount`                   | Positive, up to 7 decimals. Leave it out to let the payer choose.                                                                                                                    |
| `assetCode`, `assetIssuer` | Both or neither. Leave both out for XLM.                                                                                                                                             |
| `memo`                     | `{ type: "text" \| "id" \| "hash" \| "return", value }`. Text is at most 28 bytes; hash and return take 64 hex characters (the link carries them base64-encoded, as SEP-7 requires). |
| `message`                  | Shown by the wallet. At most 300 characters.                                                                                                                                         |
| `networkPassphrase`        | Set it for anything but the public network: wallets assume public when it is missing.                                                                                                |
| `callback`                 | An `https://` URL. The wallet POSTs the signed transaction there instead of submitting it.                                                                                           |
| `originDomain`             | Your domain, for a signed link. See [Signed links](#signed-links).                                                                                                                   |

## Create a transaction link

Build and serialize the transaction yourself, then wrap it:

```ts
const uri = createTransactionUri({
  xdr: transaction.toXdr(),
  pubkey: "GD…", // the account that should sign, if you know it
  networkPassphrase: Networks.TESTNET,
  message: "Sign to join the pool",
})
```

`xdr` must decode as a transaction envelope. `replace` takes [SEP-11 Txrep](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0011.md) fields the wallet should ask the user to fill in.

## Read a link

```ts
const request = parseStellarUri(scannedText)

if (request.operation === "pay") {
  request.destination // validated G… or M… account
  request.amount // "12.50" or undefined
  request.memo // { type: "id", value: "42" }
} else {
  request.xdr // validated transaction envelope
}
request.originVerified // always false — see below
```

`parseStellarUri` checks every field the same way the create functions do. A link that breaks any rule throws a `StellarError` with code `VALIDATION_ERROR`. That covers:

- another scheme or operation
- invalid addresses, amounts, assets or memos
- a non-transaction `xdr`
- a `msg` over 300 characters
- a non-`https` callback
- a malformed `origin_domain`
- a duplicated parameter
- broken percent-encoding

Unknown parameters are ignored, as SEP-7 asks.

## Signed links

A link can carry `origin_domain` and a `signature`. The signature is made with the `URI_REQUEST_SIGNING_KEY` published in that domain's `stellar.toml`. Without checking it, anyone can put any domain in a link.

Sign on your server, never in the browser:

```ts
import { Keypair } from "@stellar/stellar-sdk"

const unsigned = createPaymentUri({ destination, amount: "10", originDomain: "shop.example.com" })
const signed = signStellarUri(unsigned, Keypair.fromSecret(process.env.URI_SIGNING_SECRET!))
```

Verify before you show the domain to anyone:

```ts
// Fetches https://<origin_domain>/.well-known/stellar.toml and checks the signature.
const verified = await verifyStellarUriOrigin(signed)

// Or, when you already know the key:
verifyStellarUriSignature(signed, "GB…URI_REQUEST_SIGNING_KEY")
```

Both return `false` for an unsigned, tampered or malformed link, or when the domain cannot be reached. They never throw. The signature must be the link's last parameter, so nothing can be appended after it.

## Show the details before signing

> **Warning:** a parsed link is untrusted input, whoever sent it and however it arrived: QR code, deep link, email or chat.

Before you ask a wallet to sign:

1. Show the user the destination, asset, amount, memo and network, or decode and show every operation of a `tx` link.
2. Show `origin_domain` only when `verifyStellarUriOrigin` returned `true`. Otherwise say the sender is unknown.
3. Check that `networkPassphrase` matches the network your app is on.
4. Ask the user to confirm.

Never sign a transaction just because it arrived in a link.
