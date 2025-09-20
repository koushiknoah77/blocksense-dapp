import { useEffect, useRef, useState, useCallback } from 'react'
import { getProvider, readLatestPrice } from '../blocksense'

export default function useBlocksenseTicker(providerOrRpc, feedAddress, opts = {}) {
  const {
    pollInterval = 15000,
    maxHistory = 300,
    startPollingIfNoWS = true,
    freezeOnError = false,
    debug = false
  } = opts

  const DEBUG = debug || (import.meta.env.VITE_DEBUG === 'true')

  const [price, setPrice] = useState(null)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [rawAnswer, setRawAnswer] = useState(null)
  const [decimals, setDecimals] = useState(null)

  const historyRef = useRef([])
  const [, setTick] = useState(0)
  const providerRef = useRef(null)
  const pollTimerRef = useRef(null)
  const reconnectTimerRef = useRef(null)
  const onBlockRef = useRef(null)
  const backoffRef = useRef(1000)

  const log = useCallback((...args) => { if (DEBUG) console.debug('[useBlocksenseTicker]', ...args) }, [DEBUG])

  const pushHistory = useCallback((v, ts = Date.now()) => {
    const val = Number(v)
    if (!Number.isFinite(val)) return
    const t = Number(ts)
    let next = historyRef.current.slice()
    if (next.length && next[next.length - 1].t === t) {
      next[next.length - 1] = { t, v: val }
    } else {
      next.push({ t, v: val })
    }
    if (next.length > maxHistory) next = next.slice(next.length - maxHistory)
    historyRef.current = next
    setTick(n => n + 1)
  }, [maxHistory])

  const fetchAndApply = useCallback(async (prov) => {
    if (!feedAddress) {
      const e = new Error('No feed address')
      e.code = 'NO_FEED'
      throw e
    }
    try {
      const providerToUse = prov || providerRef.current || getProvider(true)
      const res = await readLatestPrice(providerToUse, feedAddress)

      if (!res || res.price == null || !Number.isFinite(Number(res.price))) {
        const e = new Error('INVALID_PRICE')
        e.code = 'INVALID_PRICE'
        throw e
      }

      const p = Number(res.price)
      const updatedAtMs = res.updatedAt && Number.isFinite(Number(res.updatedAt)) ? Number(res.updatedAt) * 1000 : Date.now()

      setPrice(p)
      setRawAnswer(res.rawAnswer ?? null)
      setDecimals(res.decimals ?? null)
      setError(null)
      pushHistory(p, updatedAtMs)

      log('fetched', { feed: feedAddress, price: p, updatedAtMs, decimals: res.decimals })
      return { ok: true, ...res, price: p, updatedAtMs }
    } catch (err) {
      const eobj = {
        message: err?.message || String(err),
        code: err?.code || 'UNKNOWN',
        raw: err?.raw || null
      }
      setError(eobj)
      setStatus('error')
      log('fetch error', eobj)

      if (freezeOnError && historyRef.current.length) {
        const last = historyRef.current[historyRef.current.length - 1]
        pushHistory(last.v, Date.now())
      } else {
        historyRef.current = []
        setPrice(null)
        setRawAnswer(null)
        setDecimals(null)
      }
      throw err
    }
  }, [feedAddress, pushHistory, freezeOnError, log])

  const startPolling = useCallback((prov) => {
    if (pollTimerRef.current) return
    setStatus('polling')
    fetchAndApply(prov).catch(() => {})
    pollTimerRef.current = setInterval(() => {
      fetchAndApply(prov).catch(() => {})
    }, Math.max(1000, pollInterval))
  }, [fetchAndApply, pollInterval])

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [])

  const stopAll = useCallback(() => {
    stopPolling()
    const prov = providerRef.current
    try {
      if (prov && typeof prov.removeListener === 'function' && onBlockRef.current) {
        prov.removeListener('block', onBlockRef.current)
      }
    } catch (e) { /* ignore */ }
    providerRef.current = null
    setStatus('offline')
  }, [stopPolling])

  const trySetupProvider = useCallback(async () => {
    stopPolling()
    if (!feedAddress) {
      setError({ message: 'No feed address provided', code: 'NO_FEED' })
      setStatus('idle')
      return
    }
    setError(null)
    setStatus('connecting')

    try {
      let prov = null
      let rpcInput = providerOrRpc

      // Browser safety: convert any wss:// -> https:// so we *don't* try WebSocketProvider in the browser
      const isBrowser = typeof window !== 'undefined'
      if (typeof rpcInput === 'string' && /^wss?:\/\//i.test(rpcInput) && isBrowser) {
        const fallback = rpcInput.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://')
        log('converted ws->http for browser fallback', { original: rpcInput, fallback })
        rpcInput = fallback
      }

      // 1) If provider-like object passed
      if (rpcInput && typeof rpcInput === 'object' && (typeof rpcInput.getNetwork === 'function' || typeof rpcInput.call === 'function')) {
        prov = rpcInput
      }
      // 2) If a URL string is passed, construct provider (v5/v6)
      else if (typeof rpcInput === 'string') {
        // --- robust dynamic import & provider construction ---
        const imported = await import('ethers')
        // Normalize shapes: import('ethers') may expose default, named, or nested ethers
        const ethersLib = (imported && (imported.default || imported.ethers || imported)) || {}

        const JsonRpcProviderCtor = ethersLib.JsonRpcProvider || (ethersLib.providers && ethersLib.providers.JsonRpcProvider)
        const WebSocketProviderCtor = ethersLib.WebSocketProvider || (ethersLib.providers && ethersLib.providers.WebSocketProvider)

        const isWsUrl = /^wss?:\/\//i.test(rpcInput)

        if (isWsUrl) {
          if (WebSocketProviderCtor && typeof WebSocketProviderCtor === 'function') {
            prov = new WebSocketProviderCtor(rpcInput)
          } else {
            // Browser fallback: convert WS -> HTTPS and use JsonRpcProvider if available
            if (typeof window !== 'undefined') {
              const fallbackHttp = rpcInput.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://')
              if (JsonRpcProviderCtor && typeof JsonRpcProviderCtor === 'function') {
                console.warn('WebSocketProvider not available in this ethers build; falling back to HTTP JsonRpcProvider for browser environment. URL ->', fallbackHttp)
                prov = new JsonRpcProviderCtor(fallbackHttp)
              } else {
                console.warn('Neither WebSocketProvider nor JsonRpcProvider constructors available after import. Falling back to bundled getProvider().')
                prov = getProvider(true)
              }
            } else {
              // non-browser: throw so outer catch can attempt fallback
              throw Object.assign(new Error('WebSocketProvider not available in this ethers build'), { code: 'NO_WS_PROVIDER' })
            }
          }
        } else {
          if (JsonRpcProviderCtor && typeof JsonRpcProviderCtor === 'function') {
            prov = new JsonRpcProviderCtor(rpcInput)
          } else {
            console.warn('JsonRpcProvider constructor not found on imported ethers module. Falling back to getProvider(true).')
            prov = getProvider(true)
          }
        }
      }
      // 3) fallback
      else {
        prov = getProvider(true)
      }

      providerRef.current = prov

      const supportsOn = prov && typeof prov.on === 'function' && typeof prov.removeListener === 'function'
      if (supportsOn) {
        setStatus('connected')
        await fetchAndApply(prov).catch(() => {})

        const onBlock = async () => { try { await fetchAndApply(prov) } catch {} }
        onBlockRef.current = onBlock
        try { prov.on('block', onBlock) } catch (e) { /* ignore */ }

        try {
          const maybeWS =
            prov && (prov._websocket || (prov.connection && prov.connection.websocket) || (prov.connection && prov.connection.ws)) ||
            (prov.ws && (prov.ws.socket || prov.ws))

          if (maybeWS && typeof maybeWS === 'object') {
            if (typeof maybeWS.addEventListener === 'function') {
              maybeWS.addEventListener('open', () => { backoffRef.current = 1000; setStatus('connected') })
              maybeWS.addEventListener('close', () => {
                setStatus('connecting')
                stopPolling()
                if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
                const backoff = backoffRef.current
                reconnectTimerRef.current = setTimeout(() => {
                  backoffRef.current = Math.min(backoff * 1.5, 30000)
                  trySetupProvider()
                }, backoff)
                backoffRef.current = Math.min(backoff * 1.5, 30000)
              })
              maybeWS.addEventListener('error', () => { try { maybeWS.close && maybeWS.close() } catch {} })
            } else {
              if (typeof maybeWS.onopen === 'function') maybeWS.onopen = () => { backoffRef.current = 1000; setStatus('connected') }
              if (typeof maybeWS.onclose === 'function' || 'onclose' in maybeWS) {
                maybeWS.onclose = () => {
                  setStatus('connecting')
                  stopPolling()
                  if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
                  const backoff = backoffRef.current
                  reconnectTimerRef.current = setTimeout(() => {
                    backoffRef.current = Math.min(backoff * 1.5, 30000)
                    trySetupProvider()
                  }, backoff)
                  backoffRef.current = Math.min(backoff * 1.5, 30000)
                }
              }
              if ('onerror' in maybeWS) {
                maybeWS.onerror = () => { try { maybeWS.onclose && maybeWS.onclose() } catch {} }
              }
            }
          }
        } catch (e) {
          log('ws lifecycle hook guard error', String(e))
        }
      } else {
        if (startPollingIfNoWS) {
          setStatus('polling')
          await fetchAndApply(prov).catch(() => {})
          startPolling(prov)
        } else {
          setStatus('idle')
        }
      }
    } catch (e) {
      const eobj = { message: e?.message || String(e), code: e?.code || 'SETUP_FAILED' }
      setError(eobj)
      log('provider setup error', eobj)
      try {
        const fallback = getProvider(true)
        providerRef.current = fallback
        if (startPollingIfNoWS) {
          setStatus('polling')
          await fetchAndApply(fallback).catch(() => {})
          startPolling(fallback)
        } else {
          setStatus('offline')
        }
      } catch {
        setStatus('offline')
      }
    }
  }, [providerOrRpc, feedAddress, fetchAndApply, startPolling, startPollingIfNoWS, stopPolling, log])

  const refresh = useCallback(async () => {
    try { await fetchAndApply(providerRef.current || getProvider(true)) } catch {}
  }, [fetchAndApply])

  useEffect(() => {
    historyRef.current = []
    setPrice(null)
    setRawAnswer(null)
    setDecimals(null)
    setError(null)

    trySetupProvider()

    return () => {
      stopAll()
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }
    }
  }, [feedAddress, providerOrRpc, pollInterval, maxHistory, trySetupProvider, stopAll])

  return {
    price,
    history: historyRef.current.slice(),
    status,
    error,
    refresh,
    stop: stopAll,
    rawAnswer,
    decimals
  }
}
