import { parseAccountType, parseEnvironment, parseOrchestrator } from './cli'
import { createV1Driver } from './drivers/v1'
import { createV2Driver } from './drivers/v2'

export const main = async () => {
  const environmentString = await parseEnvironment()
  const orchestrator = parseOrchestrator(environmentString)

  const accountType = parseAccountType()
  const driver =
    orchestrator === 'v2'
      ? await createV2Driver(environmentString, accountType)
      : await createV1Driver(environmentString, accountType)

  const address = driver.address()
  console.log(`Account address: ${address} (${accountType})`)
}

main()
