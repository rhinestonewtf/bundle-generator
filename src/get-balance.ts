import { config } from 'dotenv'
import { formatUnits } from 'viem'
import {
  parseAccountType,
  parseEnvironment,
  parseNetworkType,
  parseOrchestrator,
} from './cli.js'
import { createRhinestoneAccount } from './drivers/v1.js'
import { getChainById } from './utils/chains.js'

config()

export const main = async () => {
  const environmentString = await parseEnvironment()
  if (parseOrchestrator(environmentString) === 'v2') {
    console.error(
      'Error: pnpm balance reads the orchestrator v1 portfolio; v2 has no portfolio endpoint. Use --orch v1.',
    )
    process.exit(1)
  }

  const networkType = await parseNetworkType()

  const accountType = parseAccountType()
  const rhinestoneAccount = await createRhinestoneAccount(
    environmentString,
    accountType,
  )

  const address = rhinestoneAccount.getAddress()
  console.log(`Account: ${address}\n`)

  console.log('Portfolio (via Rhinestone SDK):')
  const isTestnet = networkType === 'testnet'
  const portfolio = await rhinestoneAccount.getPortfolio(isTestnet)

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

main().catch(console.error)
