import { onTestFinished } from 'bun:test'
import { generatePrivateKey } from 'viem/accounts'

export function useTestOwner() {
  const environment = process.env
  onTestFinished(() => {
    process.env = environment
  })
  process.env = {
    DEV_API_KEY: 'offline',
    OWNER_PRIVATE_KEY: generatePrivateKey(),
  }
}
