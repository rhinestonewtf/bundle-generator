import { type Address, getAddress, zeroAddress } from 'viem'

export type Holding = {
  chain: number
  symbol: string
  address: Address
  decimals: number
}

const eth = (chain: number): Holding => ({
  chain,
  symbol: 'ETH',
  address: zeroAddress,
  decimals: 18,
})
const usdc = (chain: number, address: Address): Holding => ({
  chain,
  symbol: 'USDC',
  address,
  decimals: 6,
})
export const known = [
  eth(8453),
  usdc(8453, '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'),
  {
    chain: 8453,
    symbol: 'WETH',
    address: '0x4200000000000000000000000000000000000006',
    decimals: 18,
  },
  eth(42161),
  usdc(42161, '0xaf88d065e77c8cc2239327c5edb3a432268e5831'),
  eth(84532),
  usdc(84532, '0x036cbd53842c5426634e7929541ec2318f3dcf7e'),
  {
    chain: 42220,
    symbol: 'CELO',
    address: '0x471ece3750da237f93b8e339c536989b8978a438',
    decimals: 18,
  },
] satisfies Holding[]
const [baseEth, baseUsdc, baseWeth, , arbitrumUsdc, , sepoliaUsdc, celo] = known
export const usdcAddress = sepoliaUsdc.address

const evm = (chainId: number, network: string, tokens: Holding[]) => ({
  caip2: `eip155:${chainId}`,
  name: chainId === 84532 ? 'Base Sepolia' : `Chain ${chainId}`,
  vmType: 'evm',
  network,
  tokens: tokens.map(({ symbol, address, decimals }) => ({
    symbol,
    address: getAddress(address),
    decimals,
  })),
})

export const artifact = {
  version: 'test',
  chains: {
    8453: evm(8453, 'mainnet', [baseEth, baseUsdc, baseWeth]),
    42161: evm(42161, 'mainnet', [arbitrumUsdc]),
    84532: evm(84532, 'testnet', [sepoliaUsdc]),
    42220: evm(42220, 'mainnet', [celo]),
    99901: evm(99901, 'mainnet', []),
    792703809: {
      caip2: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      name: 'Solana',
      vmType: 'svm',
      network: 'mainnet',
      tokens: [
        {
          symbol: 'USDC',
          address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
          decimals: 6,
        },
      ],
    },
  },
}
