// src/blocksense.js
// Fully patched version with tolerant ethers import shape handling

import * as _ethers from 'ethers'

/* env */
export const RPC_FROM_ENV = import.meta.env.VITE_AURORA_RPC || import.meta.env.VITE_RPC || 'https://testnet.aurora.dev'
export const WS_FROM_ENV = import.meta.env.VITE_AURORA_WS || null
export const DEFAULT_FEED_ADDR = import.meta.env.VITE_DEFAULT_FEED_ADDR || ''

/* ABIs */
const aggregatorAbi = [
  'function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)',
  'function latestAnswer() view returns (int256)',
  'function decimals() view returns (uint8)'
]

const registryAbi = ['function getFeed(address, address) view returns (address)']

/* normalize ethers import shape */
function _normalizeEthersTopLevel(ethersImport) {
  // import may be: namespace (import * as ethers), or default (import ethers), or have nested .ethers
  if (!ethersImport) return {}
  // If it's a namespace object created by `import * as _ethers`, it likely already has the members
  // Some bundlers place the library under `.default` or `.ethers` — normalize those shapes
  return ethersImport.default || ethersImport.ethers || ethersImport || {}
}

const E = _normalizeEthersTopLevel(_ethers)

/* cached provider */
let _cachedJsonRpcProvider = null

export function getProvider(preferRpc = true) {
  try {
    const ethersLib = _normalizeEthersTopLevel(_ethers)

    if (preferRpc && typeof ethersLib.JsonRpcProvider !== 'undefined') {
      if (!_cachedJsonRpcProvider) _cachedJsonRpcProvider = new ethersLib.JsonRpcProvider(RPC_FROM_ENV)
      return _cachedJsonRpcProvider
    }
  } catch (e) { /* ignore */ }

  if (typeof window !== 'undefined' && window.ethereum) {
    try {
      const ethersLib = _normalizeEthersTopLevel(_ethers)
      if (typeof ethersLib.BrowserProvider !== 'undefined') {
        try { return new ethersLib.BrowserProvider(window.ethereum) } catch (e) { /* fallback */ }
      }
    } catch (e) { /* ignore */ }

    try {
      const ethersLib = _normalizeEthersTopLevel(_ethers)
      if (ethersLib.providers && typeof ethersLib.providers.Web3Provider !== 'undefined') {
        try { return new ethersLib.providers.Web3Provider(window.ethereum) } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
  }

  if (E && E.providers && typeof E.providers.JsonRpcProvider !== 'undefined') {
    if (!_cachedJsonRpcProvider) _cachedJsonRpcProvider = new E.providers.JsonRpcProvider(RPC_FROM_ENV)
    return _cachedJsonRpcProvider
  }

  if (typeof E.JsonRpcProvider !== 'undefined') {
    if (!_cachedJsonRpcProvider) _cachedJsonRpcProvider = new E.JsonRpcProvider(RPC_FROM_ENV)
    return _cachedJsonRpcProvider
  }

  throw new Error('No usable ethers provider found. Ensure ethers is installed and RPC is set.')
}

export function createProviderFromUrl(url) {
  if (!url) throw new Error('createProviderFromUrl requires a url')

  const ethersLib = _normalizeEthersTopLevel(_ethers)
  const isWs = /^wss?:\/\//i.test(url)
  if (!isWs) {
    if (typeof ethersLib.JsonRpcProvider !== 'undefined') return new ethersLib.JsonRpcProvider(url)
    if (ethersLib.providers && typeof ethersLib.providers.JsonRpcProvider !== 'undefined') return new ethersLib.providers.JsonRpcProvider(url)
    throw new Error('No JsonRpcProvider available in this ethers build')
  }

  // Try WebSocket provider (v6/v5) — if not present and running in browser, fallback to HTTP
  try {
    if (typeof ethersLib.WebSocketProvider !== 'undefined') return new ethersLib.WebSocketProvider(url)
  } catch (e) { /* ignore */ }
  try {
    if (ethersLib.providers && typeof ethersLib.providers.WebSocketProvider !== 'undefined') return new ethersLib.providers.WebSocketProvider(url)
  } catch (e) { /* ignore */ }

  if (typeof window !== 'undefined') {
    const httpUrl = url.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://')
    console.warn('WebSocketProvider not available in this ethers build; falling back to HTTP(S) JsonRpcProvider ->', httpUrl)
    if (typeof ethersLib.JsonRpcProvider !== 'undefined') return new ethersLib.JsonRpcProvider(httpUrl)
    if (ethersLib.providers && typeof ethersLib.providers.JsonRpcProvider !== 'undefined') return new ethersLib.providers.JsonRpcProvider(httpUrl)
    const e = new Error('NO_WS_PROVIDER_AND_NO_JSONRPC')
    e.code = 'NO_WS_PROVIDER'
    throw e
  }

  const err = new Error('WebSocketProvider not available in this ethers build')
  err.code = 'NO_WS_PROVIDER'
  throw err
}

export function providerFromEnv(preferWs = false) {
  if (preferWs && WS_FROM_ENV) {
    try {
      return createProviderFromUrl(WS_FROM_ENV)
    } catch (e) {
      if (e && e.code === 'NO_WS_PROVIDER' && typeof window !== 'undefined') {
        // in browser, silently fall back
      } else {
        throw e
      }
    }
  }
  return createProviderFromUrl(RPC_FROM_ENV)
}

export async function resolveFeedAddress(provider, baseAddress, quoteAddress) {
  const registryAddr = import.meta.env.VITE_REGISTRY_ADDR || ''
  if (!registryAddr) return null
  if (!provider) throw new Error('Provider required to resolve registry feed')
  const registry = new E.Contract(registryAddr, registryAbi, provider)
  try {
    const feed = await registry.getFeed(baseAddress, quoteAddress)
    if (!feed || String(feed).replace(/0x0+/, '') === '') return null
    return String(feed)
  } catch (err) {
    return null
  }
}

/* safe conversions */
function toStringSafe(val) {
  if (val === null || val === undefined) return null
  if (typeof val === 'bigint') return val.toString()
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : null
  if (typeof val === 'object' && val !== null) {
    try {
      const s = String(val.toString())
      if (s && s !== '[object Object]') return s
    } catch (e) { /* ignore */ }
  }
  try { return String(val) } catch (e) { return null }
}

function toNumberSafe(val, fallback = 8) {
  if (val === null || val === undefined) return fallback
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback
  if (typeof val === 'bigint') return Number(val)
  const s = toStringSafe(val)
  if (s) {
    const n = Number(s)
    return Number.isFinite(n) ? n : fallback
  }
  return fallback
}

export async function readLatestPrice(providerOrRpc, feedAddress) {
  let provider = providerOrRpc

  if (typeof providerOrRpc === 'string') {
    provider = createProviderFromUrl(providerOrRpc)
  }

  if (!provider) provider = getProvider(true)

  if (!feedAddress) {
    if (!DEFAULT_FEED_ADDR) {
      const e = new Error('No feed address provided. Set VITE_DEFAULT_FEED_ADDR or pass feedAddress.')
      e.code = 'NO_FEED'
      throw e
    }
    feedAddress = DEFAULT_FEED_ADDR
  }

  try {
    const code = await provider.getCode(feedAddress)
    if (!code || String(code).replace(/0x0+/, '') === '') {
      const e = new Error(`NO_CONTRACT: no contract code at ${feedAddress} (provider ${provider.connection?.url || 'unknown'})`)
      e.code = 'NO_CONTRACT'
      throw e
    }
  } catch (getCodeErr) {
    const e = new Error(`GET_CODE_FAILED: ${getCodeErr?.message || getCodeErr}`)
    e.code = 'GET_CODE_FAILED'
    throw e
  }

  const contract = new E.Contract(feedAddress, aggregatorAbi, provider)

  async function rawCallFor(sig) {
    try {
      const iface = new E.utils.Interface([sig])
      const fn = sig.split('(')[0].replace('function ', '')
      const data = iface.encodeFunctionData(fn, [])
      const res = await provider.call({ to: feedAddress, data }).catch(() => null)
      return { raw: res || null, iface, method: fn }
    } catch (e) {
      return { raw: null, iface: null, method: sig }
    }
  }

  try {
    const round = await contract.latestRoundData()
    const answerRaw = round?.[1] ?? null
    const updatedRaw = round?.[3] ?? null

    let decimalsRaw = 8
    try { decimalsRaw = await contract.decimals() } catch (dErr) { decimalsRaw = 8 }

    const rawAnswerStr = toStringSafe(answerRaw)
    if (!rawAnswerStr) {
      const rawCheck = await rawCallFor('function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)')
      const e = new Error(`EMPTY_RESULT: latestRoundData returned empty answer (raw=${rawCheck.raw})`)
      e.code = 'EMPTY_RESULT'
      e.raw = rawCheck.raw
      throw e
    }

    const decimals = toNumberSafe(decimalsRaw, 8)
    const price = Number(rawAnswerStr) / Math.pow(10, decimals)

    let updatedAtNum = null
    if (updatedRaw !== null && updatedRaw !== undefined) {
      const uStr = toStringSafe(updatedRaw)
      if (uStr) {
        const uNum = Number(uStr)
        if (Number.isFinite(uNum) && uNum > 0) updatedAtNum = uNum
      }
    }
    if (!updatedAtNum) updatedAtNum = Math.floor(Date.now() / 1000)

    return { price, rawAnswer: rawAnswerStr, decimals, updatedAt: Number(updatedAtNum) }
  } catch (err) {
    try {
      const rawCheck = await rawCallFor('function latestAnswer() view returns (int256)')
      if (!rawCheck.raw || rawCheck.raw === '0x') {
        const e = new Error(`BAD_DATA: latestAnswer() returned empty (${String(rawCheck.raw)})`)
        e.code = 'BAD_DATA'
        e.raw = rawCheck.raw
        throw e
      }

      const ans = await contract.latestAnswer()
      const decimalsRaw = await contract.decimals().catch(() => 8)
      const rawAnswerStr = toStringSafe(ans)
      if (!rawAnswerStr) {
        const e = new Error('EMPTY_RESULT: latestAnswer returned empty')
        e.code = 'EMPTY_RESULT'
        throw e
      }

      const decimals = toNumberSafe(decimalsRaw, 8)
      const price = Number(rawAnswerStr) / Math.pow(10, decimals)
      return { price, rawAnswer: rawAnswerStr, decimals, updatedAt: Math.floor(Date.now() / 1000) }
    } catch (err2) {
      const finalErr = err2 && err2.message ? err2 : err
      if (!finalErr.code) finalErr.code = 'READ_FAILED'
      throw finalErr
    }
  }
}

export async function getPriceWithFallback(feedAddr, options = {}) {
  const { preferWs = false } = options

  if (preferWs && WS_FROM_ENV) {
    try {
      return await readLatestPrice(WS_FROM_ENV, feedAddr)
    } catch (err) {
      if (err && err.code === 'NO_WS_PROVIDER') {
        console.warn('WS provider not available in this build; falling back to RPC. (code=NO_WS_PROVIDER)')
      } else {
        console.warn('WS read failed, falling back to RPC:', err?.message || err)
      }
    }
  }

  return await readLatestPrice(RPC_FROM_ENV, feedAddr)
}
