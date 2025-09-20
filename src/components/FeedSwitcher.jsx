// src/components/FeedSwitcher.jsx (debug version)
import React, { useEffect, useState } from "react";
import * as Ethers from "ethers";

/**
 * createProvider(url)
 * Attempts to create a JsonRpcProvider that works with either ethers v5 or v6.
 * Falls back to ethers.getDefaultProvider if necessary.
 */
function createProvider(url) {
  const rpc = url || "https://testnet.aurora.dev";
  try {
    // ethers v5 style
    if (Ethers?.providers && Ethers.providers.JsonRpcProvider) {
      return new Ethers.providers.JsonRpcProvider(rpc);
    }
    // ethers v6 style
    if (Ethers?.JsonRpcProvider) {
      return new Ethers.JsonRpcProvider(rpc);
    }
    // fallback
    if (typeof Ethers.getDefaultProvider === "function") {
      return Ethers.getDefaultProvider(rpc);
    }
  } catch (e) {
    console.error("createProvider error", e);
  }
  throw new Error("Unable to create JsonRpcProvider from ethers. Check version or import style.");
}

const ABI = [
  "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
  "function decimals() view returns (uint8)"
];

export default function FeedSwitcher({ blocksenseFeed, customFeed, rpcUrl }) {
  const [currentAddr, setCurrentAddr] = useState(customFeed || blocksenseFeed || "");
  const [price, setPrice] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    let intervalId = null;

    async function fetchOnce() {
      console.groupCollapsed("[FeedSwitcher] fetchOnce start");
      console.log("props:", { blocksenseFeed, customFeed, rpcUrl });
      console.log("currentAddr:", currentAddr);

      if (!currentAddr) {
        console.log("No feed address set - aborting fetch");
        console.groupEnd();
        setPrice(null);
        setUpdatedAt(null);
        setError(null);
        return;
      }

      let provider;
      try {
        provider = createProvider(rpcUrl);
        // provider.connection is often present in v5; v6 provider prints its own inspect
        console.log("Provider created:", provider && provider.connection ? provider.connection : provider);
      } catch (e) {
        console.error("Provider creation failed:", e);
        setError("Provider creation failed: " + (e.message || e));
        console.groupEnd();
        return;
      }

      // Basic RPC health check
      try {
        // getBlockNumber is available in v5 & v6
        const bn = await provider.getBlockNumber();
        console.log("RPC reachable — latest block:", bn);
      } catch (e) {
        console.error("RPC health check failed (getBlockNumber):", e);
        setError("RPC health check failed: " + (e.message || e));
        console.groupEnd();
        return;
      }

      try {
        const contract = new Ethers.Contract(currentAddr, ABI, provider);
        console.log("Contract instance created:", contract.address || contract);
        const d = await contract.latestRoundData();
        const dec = await contract.decimals();
        console.log("raw latestRoundData:", d);
        console.log("decimals:", dec && dec.toString ? dec.toString() : dec);

        const raw = d[1].toString();
        const decimals = Number(dec.toString());
        const priceNum = Number(raw) / Math.pow(10, decimals);
        const updatedAtUnix = Number(d[3].toString());

        if (mounted) {
          setPrice(Number.isFinite(priceNum) ? priceNum : null);
          setUpdatedAt(Number.isFinite(updatedAtUnix) ? new Date(updatedAtUnix * 1000).toISOString() : null);
          setError(null);
        }
      } catch (e) {
        console.error("Contract call failed:", e);
        setPrice(null);
        setUpdatedAt(null);
        setError("Contract call failed: " + (e.message || e));
      }

      console.groupEnd();
    }

    // initial fetch + polling
    fetchOnce();
    intervalId = setInterval(fetchOnce, 30000);

    return () => {
      mounted = false;
      if (intervalId) clearInterval(intervalId);
    };
  }, [currentAddr, rpcUrl, blocksenseFeed, customFeed]);

  return (
    <div style={{ padding: 12, borderRadius: 8, background: "#071014", color: "#b7f5d1", marginBottom: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
        <button
          onClick={() => setCurrentAddr(blocksenseFeed)}
          style={{ padding: "6px 10px", borderRadius: 6, cursor: "pointer" }}
        >
          Blocksense
        </button>
        <button
          onClick={() => setCurrentAddr(customFeed)}
          style={{ padding: "6px 10px", borderRadius: 6, cursor: "pointer" }}
        >
          My Feed
        </button>
        <div style={{ marginLeft: "auto", fontSize: 12 }}>
          {currentAddr ? `${currentAddr.slice(0, 8)}…${currentAddr.slice(-6)}` : "No feed selected"}
        </div>
      </div>

      <div style={{ fontSize: 12, marginBottom: 4 }}>Address:</div>
      <div style={{ fontFamily: "monospace", fontSize: 13, marginBottom: 8 }}>{currentAddr || "—"}</div>

      <div style={{ fontSize: 12 }}>Price:</div>
      <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>
        {price === null ? (error ? "error" : "loading...") : price}
      </div>

      <div style={{ fontSize: 11, color: "#9bdcb1" }}>Updated: {updatedAt || "—"}</div>

      {error && (
        <div style={{ marginTop: 8, color: "#ff8b8b", background: "rgba(255,100,100,0.03)", padding: 8, borderRadius: 6 }}>
          <strong>Error:</strong> {String(error)}
        </div>
      )}
    </div>
  );
}
