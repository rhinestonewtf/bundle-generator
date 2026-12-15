import {
  type PreparedTransactionData,
  type Quote,
  RhinestoneSDK,
  type SignedTransactionData,
  type Transaction,
  type TransactionResult,
} from '@rhinestone/sdk'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import type { IntentResult } from '../types.js'
import { SDK_RPC_OVERRIDES, toSdkDestinationChain } from '../utils/chains.js'
import { getEnvironment } from '../utils/environments.js'
import type { Driver, Route } from './types.js'

export const createRhinestoneAccount = async (
  environmentString: string,
  accountType: 'smart' | 'eoa' = 'smart',
) => {
  const owner = privateKeyToAccount(process.env.OWNER_PRIVATE_KEY! as Hex)
  const environment = getEnvironment(environmentString)
  const rhinestone = new RhinestoneSDK({
    apiKey: environment.apiKey,
    endpointUrl: environment.url,
    useDevContracts: environment.useDevContracts,
    provider: { type: 'custom', urls: SDK_RPC_OVERRIDES },
  })

  if (accountType === 'eoa') {
    return rhinestone.createAccount({
      eoa: owner,
      account: {
        type: 'eoa' as const,
      },
    })
  }

  return rhinestone.createAccount({
    owners: {
      type: 'ecdsa' as const,
      accounts: [owner],
    },
    // Pinned explicitly rather than left to the SDK default, because the
    // account address is derived from this descriptor: SDK v2 moved the default
    // from Nexus 1.2.0 to 1.2.1, which silently re-derives every account to a
    // new address and shows up as `No balances available` on an account that is
    // provably funded on-chain. Naming the version means the next default bump
    // is a visible diff here, not a stranded test account.
    //
    // Test float was migrated 1.2.0 → 1.2.1 on 2026-08-06:
    //   prod 0x5893b690…291CF → 0x5F52cca9…2446c
    //   dev  0x4326Ae48…1a428 → 0x23c66979…2A4CE
    account: { type: 'nexus' as const, version: '1.2.1' as const },
  })
}

const toRoute = (quote: Quote): Route => {
  const {
    signData: _signData,
    tokenRequirements: _tokenRequirements,
    ...details
  } = quote
  return {
    intentId: quote.intentId,
    settlementLayer: quote.settlementLayer,
    fillTimeSeconds: quote.estimatedFillTime.seconds,
    feesUsd: quote.cost.fees.total.usd,
    appFeeUsd: quote.cost.fees.breakdown.app?.usd ?? 0,
    details,
  }
}

/** Orchestrator v1, through `@rhinestone/sdk` 2.8. */
export const createV1Driver = async (
  environmentString: string,
  accountType: 'smart' | 'eoa' = 'smart',
): Promise<
  Driver<PreparedTransactionData, SignedTransactionData, TransactionResult>
> => {
  const account = await createRhinestoneAccount(environmentString, accountType)
  return {
    check: () => undefined,
    address: () => account.getAddress(),
    prepare: async (request) => {
      // SDK's `Transaction` is a discriminated union (SameChain | CrossChainEvm |
      // CrossChainNonEvm) keyed on the `targetChain` / `tokenRequests` shape.
      // The intent JSON we read is permissive and chain-agnostic, so we build a
      // single shape and let the SDK route it at runtime.
      const transaction = await account.prepareTransaction({
        ...request,
        targetChain: toSdkDestinationChain(request.targetChain),
      } as Transaction)
      return {
        best: toRoute(transaction.quotes.best),
        routes: transaction.quotes.all.map(toRoute),
        quotes: transaction.quotes,
        transaction,
      }
    },
    sign: (prepared, route) =>
      account.signTransaction(prepared.transaction, {
        intentId: route.intentId,
      }),
    submit: (signed, { dryRun }) =>
      account.submitTransaction(signed, { internal_dryRun: dryRun }),
    wait: async (submitted) =>
      (await account.waitForExecution(submitted)) as IntentResult,
  }
}
