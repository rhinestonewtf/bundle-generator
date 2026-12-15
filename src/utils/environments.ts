export type OrchestratorVersion = 'v1' | 'v2'

type Environment = {
  url: string
  apiKey: string
  useDevContracts: boolean
}

const readApiKey = (envVar: string, environment: string): string => {
  const value = process.env[envVar]
  if (!value) {
    throw new Error(
      `${envVar} is required for the '${environment}' environment.`,
    )
  }
  return value
}

/** The orchestrator host for an environment and version; throws why there is none. */
export const getOrchestratorUrl = (
  environmentString: string,
  version: OrchestratorVersion,
): string => {
  switch (environmentString) {
    case 'prod':
      if (version === 'v2') {
        throw new Error(
          'orchestrator v2 is not public on prod yet (RHI-9712); use --env dev.',
        )
      }
      return 'https://v1.orchestrator.rhinestone.dev'
    case 'dev':
      return version === 'v2'
        ? 'https://dev.v2.orchestrator.rhinestone.dev'
        : 'https://dev.v1.orchestrator.rhinestone.dev'
    case 'local':
      if (version === 'v2') {
        throw new Error(
          'orchestrator v2 has no local host: its POST /intents needs auth-service and relayer-market, so it only runs in the cluster; use --env dev.',
        )
      }
      return 'http://localhost:3000'
    default:
      throw new Error('Unknown environment')
  }
}

export const getEnvironment = (
  environmentString: string,
  version: OrchestratorVersion,
): Environment => {
  const url = getOrchestratorUrl(environmentString, version)
  switch (environmentString) {
    case 'prod':
      return {
        url,
        apiKey: readApiKey('PROD_API_KEY', 'prod'),
        useDevContracts: false,
      }
    case 'dev':
      return {
        url,
        apiKey: readApiKey('DEV_API_KEY', 'dev'),
        useDevContracts: true,
      }
    case 'local':
      return {
        url,
        apiKey: readApiKey('LOCAL_API_KEY', 'local'),
        useDevContracts: true,
      }
    default:
      throw new Error('Unknown environment')
  }
}
