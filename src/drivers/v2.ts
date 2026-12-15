import type { Driver } from './types.js'

const notImplemented = (): never => {
  throw new Error(
    'This version cannot submit to orchestrator v2 yet. Use --orch v1 for token routes.',
  )
}

export const createV2Driver = async (): Promise<Driver> => ({
  check: () => undefined,
  address: notImplemented,
  prepare: notImplemented,
  sign: notImplemented,
  submit: notImplemented,
  wait: notImplemented,
})
