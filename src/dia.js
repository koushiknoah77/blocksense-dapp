import { JsonRpcProvider, Contract, formatUnits } from "ethers";

const CONSUMER_ADDRESS = import.meta.env.VITE_DIA_CONSUMER || "0xC2f9A1447f16d4850e057AE99dFe2b8F42B7a025";
const CONSUMER_ABI = ["function getLatest() view returns (uint128 timestamp, uint128 price)"];
const RPC = import.meta.env.VITE_AURORA_RPC || "https://testnet.aurora.dev";
const DIA_API_QUOTATION_URL = "https://api.diadata.org/v1/quotation/ETH";

function safeLog(...args) {
  try { console.debug("[dia.js]", ...args); } catch(e) {}
}

// read on-chain DIAConsumer.getLatest() using ethers v6
export async function readOnchainDIA() {
  safeLog("readOnchainDIA() rpc:", RPC, "consumer:", CONSUMER_ADDRESS);
  const provider = new JsonRpcProvider(RPC);
  const consumer = new Contract(CONSUMER_ADDRESS, CONSUMER_ABI, provider);

  // check code present
  try {
    const code = await provider.getCode(CONSUMER_ADDRESS);
    safeLog("contract code length:", (code || "").length);
    if (!code || code === "0x") throw new Error("NO_CONTRACT");
  } catch (err) {
    safeLog("getCode error:", err?.message || err);
    throw new Error("GET_CODE_FAILED:" + (err?.message || err));
  }

  // call getLatest
  try {
    const out = await consumer.getLatest();
    safeLog("raw getLatest output:", out);
    const ts = out[0];
    const priceRaw = out[1];
    const price = Number(formatUnits(priceRaw, 18));
    const updatedAt = Number(ts?.toString ? ts.toString() : ts) * 1000;
    if (!Number.isFinite(price) || price === 0) {
      safeLog("on-chain price invalid:", price);
      // return a structured null result instead of throwing so UI can continue to fall back
      return { price: null, updatedAt, source: "onchain" };
    }
    return { price, updatedAt, source: "onchain" };
  } catch (err) {
    safeLog("on-chain read failed:", err?.message || err);
    // rethrow so callers can set lastError if they want; caller preserves previous state
    throw err;
  }
}

// read DIA API (off-chain)
export async function readApiDIA() {
  safeLog("readApiDIA() ->", DIA_API_QUOTATION_URL);
  try {
    const res = await fetch(DIA_API_QUOTATION_URL, { cache: "no-store" });
    if (!res.ok) throw new Error("API_HTTP_" + res.status);
    const j = await res.json();
    safeLog("api response:", j);
    const price = Number(j.Price ?? j.price ?? j.last ?? j.close);
    return { price: Number.isFinite(price) ? price : null, updatedAt: Date.now(), source: "api" };
  } catch (err) {
    safeLog("API read failed:", err?.message || err);
    // return null price but include updatedAt so UI knows when the attempt happened
    return { price: null, updatedAt: Date.now(), source: "api" };
  }
}

// try on-chain then fallback to API; returned object contains source
export async function readDIAWithFallback() {
  try {
    const onchain = await readOnchainDIA();
    if (onchain && onchain.price !== null) return onchain;
    // if onchain returns null price (structured), fall back to API
    const api = await readApiDIA();
    return api;
  } catch (onchainErr) {
    safeLog("onchain failed, falling back to API:", onchainErr?.message || onchainErr);
    const api = await readApiDIA();
    return api;
  }
}
