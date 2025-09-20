// src/Sidebar.jsx
import React, { useEffect, useState } from "react";
import TokenLogo from "./TokenLogo";
import { readOnchainDIA, readApiDIA } from "./dia";
import { getPriceWithFallback } from "./blocksense";

// Blocksense feed address you provided
const BLOCKSENSE_FEED_ADDR = "0x9513c4e2d928B1Dd57e16af568A05CC84D483BF2";

export default function Sidebar() {
  const [activeFeed, setActiveFeed] = useState("dia");

  const [prices, setPrices] = useState({
    blocksense: { value: null, updatedAt: null, label: "ETH/USD", lastError: null },
    dia: {
      api: { value: null, updatedAt: null, label: "ETH/USD" },
      onchain: { value: null, updatedAt: null, label: "ETH/USD" },
      lastSource: null,
      lastError: null
    }
  });

  // Poll DIA API (every 10s)
  useEffect(() => {
    let mounted = true;
    async function fetchApi() {
      try {
        const res = await readApiDIA();
        if (!mounted) return;
        setPrices(prev => ({
          ...prev,
          dia: { ...prev.dia, api: { value: res.price, updatedAt: res.updatedAt, label: "ETH/USD" } }
        }));
      } catch (e) {
        console.error("DIA API fetch error:", e);
      }
    }
    fetchApi();
    const id = setInterval(fetchApi, 10_000);
    return () => { mounted = false; clearInterval(id); };
  }, []);

  // Poll DIA on-chain (every 15s)
  useEffect(() => {
    let mounted = true;
    async function fetchOnchainDIA() {
      try {
        const res = await readOnchainDIA();
        if (!mounted) return;
        setPrices(prev => ({
          ...prev,
          dia: {
            ...prev.dia,
            onchain: { value: res.price, updatedAt: res.updatedAt, label: "ETH/USD" },
            lastSource: "onchain",
            lastError: null
          }
        }));
      } catch (err) {
        if (!mounted) return;
        console.warn("DIA on-chain read failed:", err?.message || err);
        setPrices(prev => ({
          ...prev,
          dia: { ...prev.dia, lastError: String(err?.message || err) }
        }));
      }
    }
    fetchOnchainDIA();
    const id = setInterval(fetchOnchainDIA, 15_000);
    return () => { mounted = false; clearInterval(id); };
  }, []);

  // Poll Blocksense on-chain (every 15s)
  useEffect(() => {
    let mounted = true;
    async function fetchBlocksense() {
      try {
        const res = await getPriceWithFallback(BLOCKSENSE_FEED_ADDR, { preferWs: false });
        if (!mounted) return;
        const updatedAtMs = res.updatedAt ? Number(res.updatedAt) * 1000 : Date.now();
        setPrices(prev => ({
          ...prev,
          blocksense: { value: res.price, updatedAt: updatedAtMs, label: "ETH/USD", lastError: null }
        }));
      } catch (err) {
        if (!mounted) return;
        console.warn("Blocksense read failed:", err?.message || err);
        setPrices(prev => ({
          ...prev,
          blocksense: { ...prev.blocksense, lastError: String(err?.message || err) }
        }));
      }
    }

    fetchBlocksense();
    const id = setInterval(fetchBlocksense, 15_000);
    return () => { mounted = false; clearInterval(id); };
  }, []);

  const activeIsDIA = activeFeed === "dia";
  const diaApi = prices.dia.api;
  const diaOnchain = prices.dia.onchain;
  const diaLastError = prices.dia.lastError;
  const blocksense = prices.blocksense;

  // Choose freshest among dia onchain, dia api, blocksense
  const getEffective = () => {
    const candidates = [];
    if (diaOnchain?.value !== null) candidates.push({ ...diaOnchain, source: "dia-onchain", updatedAt: diaOnchain.updatedAt || 0 });
    if (diaApi?.value !== null) candidates.push({ ...diaApi, source: "dia-api", updatedAt: diaApi.updatedAt || 0 });
    if (blocksense?.value !== null) candidates.push({ ...blocksense, source: "blocksense", updatedAt: blocksense.updatedAt || 0 });

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (Number(b.updatedAt || 0) - Number(a.updatedAt || 0)));
    return candidates[0];
  };

  const effective = getEffective();

  const formatPrice = (val) => {
    if (val === null || val === undefined) return "—";
    return Number(val).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  };

  // text style: allow wrapping, prevent scroll
  const textLineStyle = {
    overflow: "hidden",
    wordBreak: "break-word",
    maxWidth: "100%"
  };

  return (
    <aside className="left-sidebar" role="navigation" aria-label="Price feed selector" style={{ padding: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
        <div className="brand-logo" style={{ width: 44, height: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.16)', border: '1px solid rgba(255,255,255,0.02)' }}>
          <TokenLogo token="btc" size={28} />
        </div>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16 }}>Koushik</div>
          <div style={{ fontSize: 12, color: "#9aa0a6" }}>@Koushik_Ghosh</div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setActiveFeed("dia")} aria-pressed={activeFeed === "dia"} className={`feed-btn ${activeFeed === "dia" ? "active" : ""}`} style={activeFeed === "dia" ? { ...btnStyle, ...btnActiveStyle } : btnStyle}>DIA Pricefeed</button>
          <button onClick={() => setActiveFeed("blocksense")} aria-pressed={activeFeed === "blocksense"} className={`feed-btn ${activeFeed === "blocksense" ? "active" : ""}`} style={activeFeed === "blocksense" ? { ...btnStyle, ...btnActiveStyle } : btnStyle}>Blocksense Pricefeed</button>
        </div>

        <div style={{ marginTop: 6, padding: 12, borderRadius: 12, background: "linear-gradient(180deg, rgba(0,0,0,0.12), rgba(0,0,0,0.06))", border: "1px solid rgba(255,255,255,0.02)" }}>
          <div style={{ fontSize: 12, color: "#9aa0a6" }}>Active feed</div>

          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 18 }}>{ activeIsDIA ? "DIA" : "Blocksense" }</strong>
            <div style={{ fontSize: 18, ...textLineStyle }}>
              { activeIsDIA
                ? ( effective ? `${effective.label}: $${formatPrice(effective.value)} (${effective.source})` : "loading..." )
                : ( blocksense.value !== null ? `${blocksense.label}: $${formatPrice(blocksense.value)} (blocksense)` : "loading..." )
              }
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
            { activeIsDIA && (
              <>
                <div style={{ fontSize: 11, color: "#9aa0a6", ...textLineStyle }}>
                  On-chain: { diaOnchain.updatedAt ? new Date(diaOnchain.updatedAt).toLocaleTimeString() : "no on-chain value" } { diaOnchain.value != null ? ` — $${formatPrice(diaOnchain.value)}` : "" }
                </div>
                <div style={{ fontSize: 11, color: "#9aa0a6", ...textLineStyle }}>
                  Live API: { diaApi.updatedAt ? new Date(diaApi.updatedAt).toLocaleTimeString() : "loading..." } { diaApi.value != null ? ` — $${formatPrice(diaApi.value)}` : "" }
                </div>
                { diaLastError && <div style={{ fontSize: 11, color: "salmon", ...textLineStyle }}>Last on-chain error: {diaLastError}</div> }
              </>
            )}

            { !activeIsDIA && (
              <>
                <div style={{ fontSize: 11, color: "#9aa0a6", ...textLineStyle }}>
                  Blocksense: { blocksense.updatedAt ? new Date(blocksense.updatedAt).toLocaleTimeString() : "no value" } { blocksense.value != null ? ` — $${formatPrice(blocksense.value)}` : "" }
                </div>
                { blocksense.lastError && <div style={{ fontSize: 11, color: "salmon", ...textLineStyle }}>Blocksense read error: {blocksense.lastError}</div> }
              </>
            )}
          </div>
        </div>

      </div>
    </aside>
  );
}

const btnStyle = { padding: "8px 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.03)", background: "transparent", color: "#bfc9c4", cursor: "pointer", fontWeight: 700 };
const btnActiveStyle = { background: "linear-gradient(90deg,#8afc9b,#42e06b)", color: "#07110b", border: "none", boxShadow: "0 8px 26px rgba(0,255,106,0.08)" };
