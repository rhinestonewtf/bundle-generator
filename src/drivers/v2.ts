import type { Driver } from './types.js'

const notImplemented = (): never => {
  throw new Error(
    'The orchestrator v2 driver is not implemented yet (RHI-9729).',
  )
}

/** Orchestrator v2. A stub until RHI-9729. */
export const createV2Driver = async (): Promise<Driver> => ({
  check: () => undefined,
  address: notImplemented,
  prepare: notImplemented,
  sign: notImplemented,
  submit: notImplemented,
  wait: notImplemented,
})
