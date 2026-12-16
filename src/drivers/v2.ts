import {
  type PreparedExecution,
  RhinestoneSDK,
  type SignedExecution,
  type SubmittedExecution,
} from '@rhinestone/sdk-v4'
import {
  isExecutionExpiredError,
  isIntentIdConflictError,
  isIntentRejectedError,
  isIntentSubmissionFailedError,
  isWaitForExecutionTimeoutError,
} from '@rhinestone/sdk-v4/errors'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { getEnvironment } from '../utils/environments.js'
import type { Call, ExecutionDriver } from './types.js'

export const failureCode = (error: unknown) => {
  if (isIntentRejectedError(error)) return error.reason
  if (isIntentIdConflictError(error)) return 'intent_id_conflict'
  if (isIntentSubmissionFailedError(error)) return 'submission_failed'
  if (isExecutionExpiredError(error)) return 'expired'
  if (isWaitForExecutionTimeoutError(error)) return 'timeout'
  return undefined
}

export const createV2Driver = async (
  environmentString: string,
  accountType: 'smart' | 'eoa' = 'smart',
): Promise<
  ExecutionDriver<PreparedExecution, SignedExecution, SubmittedExecution>
> => {
  const owner = privateKeyToAccount(process.env.OWNER_PRIVATE_KEY! as Hex)
  const { apiKey, useDevContracts } = getEnvironment(environmentString)
  const rhinestone = new RhinestoneSDK({
    auth: { mode: 'apiKey', apiKey },
    useDevContracts,
  })

  const owners = { type: 'ecdsa' as const, accounts: [owner] }
  const account = await rhinestone.createAccount({
    evm:
      accountType === 'eoa'
        ? { owners, eoa: owner }
        : {
            owners,
            account: { type: 'nexus' as const, version: '1.2.1' as const },
          },
  })
  return {
    address: () => account.getAddress('evm'),
    prepare: ({ chain, calls }) =>
      account.prepareExecution({ chain, calls: calls as [Call, ...Call[]] }),
    sign: (prepared) => account.signExecution(prepared),
    submit: (signed) => account.submitExecution(signed),
    wait: (submitted) => account.waitForExecution(submitted),
    failure: failureCode,
  }
}
