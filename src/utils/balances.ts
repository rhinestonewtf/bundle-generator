import type { Portfolio } from '@rhinestone/sdk'
import {
  type Address,
  BaseError,
  type Chain,
  createPublicClient,
  erc20Abi,
  http,
  type PublicClient,
  zeroAddress,
} from 'viem'
import { getChainById } from './chains.js'
import { loadRegistry } from './registry.js'

type BalanceClient = Pick<PublicClient, 'getBalance' | 'readContract'>

const createBalanceClient = (chain: Chain): BalanceClient =>
  createPublicClient({ chain, transport: http(), batch: { multicall: true } })

export const getRpcPortfolio = async (
  account: Address,
  testnet: boolean,
  createClient: (chain: Chain) => BalanceClient = createBalanceClient,
): Promise<{
  portfolio: Portfolio
  failures: { chainId: number; reason: string }[]
}> => {
  const registry = await loadRegistry()
  const chainIds = registry.sourceChainIds(testnet)
  const results = await Promise.allSettled(
    chainIds.map(async (chainId) => {
      const chain = getChainById(chainId)
      const client = createClient(chain)
      const listed = registry
        .tokens(chainId)
        .filter((token) => token.address !== zeroAddress)
      const native = chain.nativeCurrency.symbol.toUpperCase()
      const tokens = listed.some(
        (token) => token.symbol.toUpperCase() === native,
      )
        ? listed
        : [
            { ...chain.nativeCurrency, address: zeroAddress as Address },
            ...listed,
          ]
      const amounts = await Promise.all(
        tokens.map((token) =>
          token.address === zeroAddress
            ? client.getBalance({ address: account })
            : client.readContract({
                address: token.address,
                abi: erc20Abi,
                functionName: 'balanceOf',
                args: [account],
              }),
        ),
      )
      return tokens.map((token, i) => ({
        symbol: token.symbol,
        chain: chainId,
        address: token.address,
        decimals: token.decimals,
        amount: amounts[i],
      }))
    }),
  )

  const bySymbol = new Map<string, Portfolio[number]>()
  const failures: { chainId: number; reason: string }[] = []
  for (const [i, result] of results.entries()) {
    if (result.status === 'rejected') {
      const error = result.reason
      failures.push({
        chainId: chainIds[i],
        reason:
          error instanceof BaseError
            ? error.shortMessage
            : (error as Error).message,
      })
      continue
    }
    for (const { symbol, amount, ...holding } of result.value) {
      if (amount === 0n) continue
      const token = bySymbol.get(symbol) ?? { symbol, chains: [] }
      token.chains.push({ ...holding, amount })
      bySymbol.set(symbol, token)
    }
  }
  return { portfolio: [...bySymbol.values()], failures }
}
