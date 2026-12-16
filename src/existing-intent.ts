import { config } from 'dotenv'

config()

import { getReplayParams } from './cli.js'
import { createV1Driver } from './drivers/v1.js'
import { processIntent } from './main.js'

export const main = async () => {
  const replayParams = await getReplayParams()
  if (!replayParams) return
  const { intents } = replayParams

  const driver = await createV1Driver(
    replayParams.environment,
    replayParams.accountType,
  )

  const pending: Promise<unknown>[] = []
  for (const [i, intent] of intents.entries()) {
    const run = processIntent(
      intent,
      replayParams.environment,
      replayParams.executionMode,
      driver,
      replayParams.verbose,
      replayParams.quoteSelection,
    )
    if (replayParams.asyncMode) {
      pending.push(
        run.catch((error) => {
          console.error('Intent execution failed:', error)
        }),
      )
    } else {
      await run
    }

    if (i < intents.length - 1) {
      await new Promise((resolve) =>
        setTimeout(resolve, replayParams.msBetweenBundles),
      )
    }
  }

  await Promise.all(pending)
  if (replayParams.skipped !== undefined) {
    console.log(`ran ${intents.length}, skipped ${replayParams.skipped}`)
  }
}

main()
