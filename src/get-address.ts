import { config } from 'dotenv'
import { parseAccountType, parseEnvironment, parseOrchestrator } from './cli.js'
import { createDriver } from './drivers/index.js'

config()

export const main = async () => {
  const environmentString = await parseEnvironment()
  const orchestrator = parseOrchestrator(environmentString)

  const accountType = parseAccountType()
  const driver = await createDriver(
    environmentString,
    orchestrator,
    accountType,
  )

  const address = driver.address()
  console.log(`Account address: ${address} (${accountType})`)
}

main()
