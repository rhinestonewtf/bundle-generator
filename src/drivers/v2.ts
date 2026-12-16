import { RhinestoneSDK } from '@rhinestone/sdk-v4'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { getEnvironment } from '../utils/environments.js'
import type { Driver } from './types.js'

export const createV2Driver = async (
  environmentString: string,
  accountType: 'smart' | 'eoa' = 'smart',
): Promise<Pick<Driver, 'address'>> => {
  const owner = privateKeyToAccount(process.env.OWNER_PRIVATE_KEY! as Hex)
  const { apiKey, useDevContracts } = getEnvironment(environmentString)
  const rhinestone = new RhinestoneSDK({
    auth: { mode: 'apiKey', apiKey },
    useDevContracts,
  })

  const account = await rhinestone.createAccount({
    evm:
      accountType === 'eoa'
        ? { eoa: owner, account: { type: 'eoa' as const } }
        : {
            owners: { type: 'ecdsa' as const, accounts: [owner] },
            account: { type: 'nexus' as const, version: '1.2.1' as const },
          },
  })
  return { address: () => account.getAddress('evm') }
}
