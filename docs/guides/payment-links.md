# Stellar payment links (SEP-7)

Use `createPaymentUri()` for invoices and `createTransactionUri()` for prebuilt envelopes. `parseStellarUri()` validates the scheme, account, amount, asset, memo, and encoded transaction before returning structured data.

```ts
const uri = createPaymentUri({
  destination: "G...TESTNET_ACCOUNT",
  amount: "12.50",
  message: "Order #42 / thank you",
})

const request = parseStellarUri(uri)
```

Parsed links are untrusted input. The parser deliberately returns `originVerified: false`, even when `origin_domain` and `signature` are present. Verify the domain and SEP-7 signature in your own trust policy, display the destination, asset, amount, memo, and network to the user, and require confirmation before asking a wallet to sign. Never sign a transaction merely because it arrived through a QR code or deep link.
