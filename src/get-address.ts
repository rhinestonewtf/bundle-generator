import { config } from 'dotenv'
import { parseAccountType, parseEnvironment } from './cli.js'
import { createV1Driver } from './drivers/v1.js'

config()

export const main = async () => {
  const environmentString = await parseEnvironment()

  const accountType = parseAccountType()
  const driver = await createV1Driver(environmentString, accountType)

  const address = driver.address()
  console.log(`Account address: ${address} (${accountType})`)
}

main()
