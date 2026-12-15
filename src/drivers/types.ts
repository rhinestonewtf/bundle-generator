import type { Address, Chain, Hex } from 'viem'
import type {
  AppFeeRate,
  Intent,
  IntentResult,
  SettlementLayerFilter,
} from '../types.js'
import type { DestinationChainWithId } from '../utils/chains.js'

export type Call = {
  to: Address
  data: Hex
  value?: bigint
}

export type AuxiliaryFunds = Record<number, Record<Address, bigint>>

/** A token-route intent, resolved to chains and token addresses. */
export type RouteRequest = {
  sourceChains?: Chain[]
  targetChain: Chain | DestinationChainWithId
  calls: Call[]
  tokenRequests: { address: Address; amount?: bigint }[]
  sponsored: boolean
  sourceAssets?:
    | Record<number, string[]>
    | { chain: { id: number }; address: string; amount?: bigint | string }[]
  settlementLayers?: SettlementLayerFilter
  recipient?: Address
  feeAsset?: string
  appFees?: AppFeeRate
  auxiliaryFunds?: AuxiliaryFunds
}

export type Route = {
  intentId: string
  settlementLayer: string
  fillTimeSeconds: number
  feesUsd: number
  appFeeUsd: number
  /** Printed per route by `--verbose`. */
  details: unknown
}

export type Prepared<Transaction = unknown> = {
  best: Route
  routes: Route[]
  /** Printed by `--mode route`. */
  quotes: unknown
  transaction: Transaction
}

/** One orchestrator version, as `processIntent` drives it. */
export interface Driver<
  Transaction = unknown,
  Signed = unknown,
  Submitted = unknown,
> {
  /** Why this driver cannot run `intent`, or undefined. No network. */
  check(intent: Intent): string | undefined
  address(): Address
  prepare(request: RouteRequest): Promise<Prepared<Transaction>>
  sign(prepared: Prepared<Transaction>, route: Route): Promise<Signed>
  submit(signed: Signed, options: { dryRun: boolean }): Promise<Submitted>
  wait(submitted: Submitted): Promise<IntentResult>
}
