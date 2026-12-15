import type { OrchestratorVersion } from '../utils/environments.js'
import type { Driver } from './types.js'
import { createV1Driver } from './v1.js'
import { createV2Driver } from './v2.js'

export const createDriver = (
  environmentString: string,
  version: OrchestratorVersion,
  accountType: 'smart' | 'eoa' = 'smart',
): Promise<Driver> =>
  version === 'v2'
    ? createV2Driver()
    : createV1Driver(environmentString, accountType)
