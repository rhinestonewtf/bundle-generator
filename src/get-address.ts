import { config } from 'dotenv'
import { parseAccountType, parseEnvironment, requireV1 } from './cli.js'
import { createV1Driver } from './drivers/v1.js'

config()

export const main = async () => {
  const environmentString = await parseEnvironment()
  requireV1(environmentString)

  const accountType = parseAccountType()
  const driver = await createV1Driver(environmentString, accountType)

  const address = driver.address()
  console.log(`Account address: ${address} (${accountType})`)
}

main()
