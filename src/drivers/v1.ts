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
  const environment = getEnvironment(environmentString, 'v1')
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
