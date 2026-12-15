import { config } from 'dotenv'

config()

import { getReplayParams } from './cli.js'
import { createDriver } from './drivers/index.js'
import { processIntent } from './main.js'

export const main = async () => {
  const replayParams = await getReplayParams()
  const { intents } = replayParams

  const driver = await createDriver(
    replayParams.environment,
    replayParams.orchestrator,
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
}

main()
