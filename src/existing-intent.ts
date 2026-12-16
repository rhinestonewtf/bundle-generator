import { config } from 'dotenv'

config()

import { getReplayParams } from './cli.js'
import { createV1Driver } from './drivers/v1.js'
import { createV2Driver } from './drivers/v2.js'
import { processExecution, processIntent } from './main.js'

export const main = async () => {
  const replayParams = await getReplayParams()
  if (!replayParams) return
  const { intents, executions } = replayParams

  const runs: (() => Promise<unknown>)[] = []
  if (intents.length > 0) {
    const driver = await createV1Driver(
      replayParams.environment,
      replayParams.accountType,
    )
    for (const intent of intents) {
      runs.push(() =>
        processIntent(
          intent,
          replayParams.environment,
          replayParams.executionMode,
          driver,
          replayParams.verbose,
          replayParams.quoteSelection,
        ),
      )
    }
  }
  if (executions.length > 0) {
    const driver = await createV2Driver(
      replayParams.environment,
      replayParams.accountType,
    )
    for (const execution of executions) {
      runs.push(async () => {
        if (!(await processExecution(execution, driver))) process.exitCode = 1
      })
    }
  }

  const pending: Promise<unknown>[] = []
  for (const [i, run] of runs.entries()) {
    if (replayParams.asyncMode) {
      pending.push(
        run().catch((error) => {
          console.error('Intent execution failed:', error)
          process.exitCode = 1
        }),
      )
    } else {
      await run()
    }

    if (i < runs.length - 1) {
      await new Promise((resolve) =>
        setTimeout(resolve, replayParams.msBetweenBundles),
      )
    }
  }

  await Promise.all(pending)
  if (replayParams.skipped !== undefined) {
    console.log(`ran ${runs.length}, skipped ${replayParams.skipped}`)
  }
}

main()
