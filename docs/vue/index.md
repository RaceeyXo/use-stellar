# @use-stellar/vue

Vue 3 composables for the Stellar network. Every composable reads and writes through one runtime installed by the plugin, so they share a single query cache.

```bash
npm install @use-stellar/vue @stellar/stellar-sdk vue
```

## Setup

| Page                                                           | Description                                                             |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [`createStellarPlugin`](./create-stellar-plugin.md)            | Installs the runtime: network configuration and the shared query cache. |
| [`createStellarTestHarness`](./create-stellar-test-harness.md) | Provides the runtime to composables in tests, with no component tree.   |
| [`useNetwork`](./use-network.md)                               | The active network, a wallet mismatch warning, and `switchNetwork`.     |
| [`useWallet`](./use-wallet.md)                                 | Connects and disconnects a wallet, and lists the installed ones.        |

## Reading data

| Composable                                          | Description                                                                |
| --------------------------------------------------- | -------------------------------------------------------------------------- |
| [`useAccount`](./use-account.md)                    | An account's balances, signers, thresholds and flags.                      |
| [`useBalance`](./use-balance.md)                    | XLM or issued-asset balance of an account.                                 |
| [`useFederationLookup`](./use-federation-lookup.md) | Resolves a `name*domain` address to an account ID.                         |
| [`useResolveRecipient`](./use-resolve-recipient.md) | Resolves a G..., M..., or federated recipient into a destination and memo. |
| [`useClaimableBalance`](./use-claimable-balance.md) | Claimable balances an account can claim.                                   |
| [`useOperations`](./use-operations.md)              | Paginated operations for an account or a transaction.                      |
| [`usePayments`](./use-payments.md)                  | Paginated payment operations for an account.                               |
| [`usePaymentHistory`](./use-payment-history.md)     | The same payments, filtered by direction or asset.                         |
| [`useSorobanContract`](./use-soroban-contract.md)   | A read-only Soroban contract call, simulated and decoded.                  |
| [`useContractEvents`](./use-contract-events.md)     | Polls the events emitted by one or more Soroban contracts.                 |
| [`useContractData`](./use-contract-data.md)         | Reads a contract storage entry directly.                                   |

## Sending transactions

These sign with the wallet connected to the runtime.

| Composable                                                       | Description                                             |
| ---------------------------------------------------------------- | ------------------------------------------------------- |
| [`useSendPayment`](./use-send-payment.md)                        | Sends a payment in XLM or an issued asset.              |
| [`usePathPayment`](./use-path-payment.md)                        | Pays in one asset while the recipient receives another. |
| [`useAddTrustline`](./use-add-trustline.md)                      | Adds or removes a trustline to an issued asset.         |
| [`useSetOptions`](./use-set-options.md)                          | Changes account signers, thresholds, and home domain.   |
| [`useManageData`](./use-manage-data.md)                          | Writes or removes account data entries.                 |
| [`useFeeBump`](./use-fee-bump.md)                                | Wraps a signed transaction with a fee bump.             |
| [`useCreateClaimableBalance`](./use-create-claimable-balance.md) | Creates a claimable balance.                            |
| [`useClaimClaimableBalance`](./use-claim-claimable-balance.md)   | Claims one or more claimable balances.                  |
| [`useAccountMerge`](./use-account-merge.md)                      | Closes an account and sends its XLM to a destination.   |

## Signing

| Composable                                | Description                                               |
| ----------------------------------------- | --------------------------------------------------------- |
| [`useSignMessage`](./use-sign-message.md) | Signs a plain message with the connected wallet (SEP-53). |

## React equivalents

Most composables mirror a React hook. See the [React hooks reference](../hooks/use-balance.md) and the "Differences from React" section on each page.
