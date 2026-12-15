import { config } from 'dotenv'

config()

import { getReplayParams } from './cli.js'
import { createV1Driver } from './drivers/v1.js'
import { processIntent } from './main.js'

export const main = async () => {
  const replayParams = await getReplayParams()
  const { intents } = replayParams

  const driver = await createV1Driver(
    replayParams.environment,
    replayParams.accountType,
  )

  for (let i = 0; i < intents.length; i++) {
    const intent = intents[i]
    if (!replayParams.asyncMode) {
      await processIntent(
        intent,
        replayParams.environment,
        replayParams.executionMode,
        driver,
        replayParams.verbose,
        replayParams.quoteSelection,
      )
    } else {
      processIntent(
        intent,
        replayParams.environment,
        replayParams.executionMode,
        driver,
        replayParams.verbose,
        replayParams.quoteSelection,
      ).catch((error) => {
        console.error('Intent execution failed:', error)
      })
    }

    if (i < intents.length - 1) {
      await new Promise((resolve) =>
        setTimeout(resolve, replayParams.msBetweenBundles),
      )
    }
  }

  if (replayParams.skipped !== undefined) {
    console.log(`ran ${intents.length}, skipped ${replayParams.skipped}`)
  }
}

main()
