import type { Portfolio } from '@rhinestone/sdk'
import { formatUnits } from 'viem'
import {
  parseAccountType,
  parseEnvironment,
  parseNetworkType,
  parseOrchestrator,
} from './cli'
import { createRhinestoneAccount } from './drivers/v1'
import { createV2Driver } from './drivers/v2'
import { getRpcPortfolio } from './utils/balances'
import { getChainById } from './utils/chains'

const printPortfolio = (portfolio: Portfolio) => {
  if (portfolio.length === 0) {
    console.log('   No tokens found in portfolio')
  } else {
    portfolio.forEach((token) => {
      console.log(`   ${token.symbol}: (${token.chains.length} chain(s))`)
      token.chains.forEach((chain) => {
        if (chain.amount === 0n) return
        const chainFormatted = formatUnits(chain.amount, chain.decimals)
        const chainInfo = getChainById(chain.chain)
        const chainName = chainInfo?.name || `Chain ${chain.chain}`
        console.log(`     └─ ${chainName}: ${chainFormatted}`)
      })
    })
  }
}

export const main = async () => {
  const environmentString = await parseEnvironment()
  const orchestrator = parseOrchestrator(environmentString)

  const networkType = await parseNetworkType()
  const isTestnet = networkType === 'testnet'

  const accountType = parseAccountType()

  if (orchestrator === 'v2') {
    const driver = await createV2Driver(environmentString, accountType)
    const address = driver.address()
    console.log(`Account: ${address}\n`)

    console.log('Portfolio (via RPC):')
    const { portfolio, failures } = await getRpcPortfolio(address, isTestnet)
    printPortfolio(portfolio)
    for (const { chainId, reason } of failures) {
      console.warn(`   Could not read chain ${chainId}: ${reason}`)
    }
    return
  }

  const rhinestoneAccount = await createRhinestoneAccount(
    environmentString,
    accountType,
  )

  const address = rhinestoneAccount.getAddress()
  console.log(`Account: ${address}\n`)

  console.log('Portfolio (via Rhinestone SDK):')
  printPortfolio(await rhinestoneAccount.getPortfolio(isTestnet))
}

main().catch(console.error)
