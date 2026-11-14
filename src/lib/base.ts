// StockPilot — live on-chain reads for the dashboard (Base Sepolia).
// Everything here is a read-only call to the public RPC. No wallet needed.
import { ethers } from "ethers";

export const RPC_URL = "https://base-sepolia-rpc.publicnode.com";
export const CHAIN_ID = 84532;
export const AGENT = "0x743A66B5Bd75cE348c8208051CC50212DD18589a";
export const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
export const ORACLE = "0x8c4b6d52f516f39D54Ac34D8053cba3a15b0C45E";
export const VAULT = "0xC56d5f928D3e2dBC183b17797A2332BeE6db5249";
export const FROM_BLOCK = 58470661; // oracle deploy block — first StockPilot tx

export const STOCKS = [
  { symbol: "xAAPL", ticker: "AAPL", name: "Apple", address: "0x1E0b5e448d89d5ad5f61aaD1a90AA4270E5b2b4D" },
  { symbol: "xTSLA", ticker: "TSLA", name: "Tesla", address: "0x03BaF96C4440729A80e7C76cA06958C73bF93911" },
  { symbol: "xNVDA", ticker: "NVDA", name: "Nvidia", address: "0xb7BA6e7280bF8FA4d978DC0fbdC01fC4be575F8f" },
] as const;

const ORACLE_ABI = ["function getPrice(bytes32 symbol) view returns (uint128 price, uint64 updatedAt)"];
const VAULT_ABI = [
  "function quoteBuy(bytes32 symbol, uint256 usdcAmount) view returns (uint256)",
  "function quoteSell(bytes32 symbol, uint256 stockAmount) view returns (uint256)",
  "event Bought(address indexed buyer, bytes32 indexed symbol, uint256 usdcIn, uint256 stockOut, uint256 price)",
  "event Sold(address indexed seller, bytes32 indexed symbol, uint256 stockIn, uint256 usdcOut, uint256 price)",
];
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
];

export const blockscoutTx = (h: string) => `https://base-sepolia.blockscout.com/tx/${h}`;
export const blockscoutAddr = (a: string) => `https://base-sepolia.blockscout.com/address/${a}`;

export type StockLive = {
  symbol: string;
  ticker: string;
  name: string;
  address: string;
  price: number | null; // USD
  updatedAt: number | null; // unix seconds
  buyQuote: number | null; // xSTOCK received for $4 USDC
  supply: number | null;
};

export type Position = {
  symbol: string;
  ticker: string;
  amount: number; // xSTOCK
  avgEntry: number | null; // USD per share (net cost basis)
  price: number | null;
  valueUsd: number | null;
  pnlPct: number | null;
};

export type TradeEvent = {
  type: "BUY" | "SELL";
  symbol: string;
  usdc: number;
  stock: number;
  price: number;
  tx: string;
  block: number;
  time: string;
};

export type DashboardData = {
  fetchedAt: number;
  blockNumber: number;
  agentEth: number;
  agentUsdc: number;
  vaultUsdc: number;
  stocks: StockLive[];
  positions: Position[];
  trades: TradeEvent[];
};

export async function fetchDashboard(): Promise<DashboardData> {
  const provider = new ethers.JsonRpcProvider(RPC_URL, CHAIN_ID);
  const oracle = new ethers.Contract(ORACLE, ORACLE_ABI, provider);
  const vault = new ethers.Contract(VAULT, VAULT_ABI, provider);
  const usdc = new ethers.Contract(USDC, ERC20_ABI, provider);
  const sym32 = (s: string) => ethers.encodeBytes32String(s);

  const [blockNumber, agentEth, agentUsdc, vaultUsdc] = await Promise.all([
    provider.getBlockNumber(),
    provider.getBalance(AGENT),
    usdc.balanceOf(AGENT),
    usdc.balanceOf(VAULT),
  ]);

  // Live prices + quotes + supplies per stock.
  const stocks: StockLive[] = [];
  for (const s of STOCKS) {
    const token = new ethers.Contract(s.address, ERC20_ABI, provider);
    let price: number | null = null;
    let updatedAt: number | null = null;
    try {
      const [p, u] = await oracle.getPrice(sym32(s.symbol));
      price = Number(p) / 1e8;
      updatedAt = Number(u);
    } catch { /* stale / no price — show as unavailable */ }
    let buyQuote: number | null = null;
    if (price !== null) {
      try {
        const q = await vault.quoteBuy(sym32(s.symbol), BigInt(4_000_000)); // $4 USDC
        buyQuote = Number(ethers.formatEther(q));
      } catch { /* ignore */ }
    }
    let supply: number | null = null;
    try { supply = Number(ethers.formatEther(await token.totalSupply())); } catch { /* ignore */ }
    stocks.push({ symbol: s.symbol, ticker: s.ticker, name: s.name, address: s.address, price, updatedAt, buyQuote, supply });
  }

  // Trade history from vault Bought/Sold events (agent wallet only).
  const trades: TradeEvent[] = [];
  try {
    const [bought, sold] = await Promise.all([
      vault.queryFilter(vault.filters.Bought(AGENT, null), FROM_BLOCK, "latest"),
      vault.queryFilter(vault.filters.Sold(AGENT, null), FROM_BLOCK, "latest"),
    ]);
    const push = (e: ethers.Log | ethers.EventLog, type: "BUY" | "SELL") => {
      const ev = e as ethers.EventLog;
      const symbol = ethers.decodeBytes32String(ev.args.symbol as string);
      const price = Number(ev.args.price) / 1e8;
      trades.push({
        type,
        symbol,
        usdc: type === "BUY" ? Number(ev.args.usdcIn) / 1e6 : Number(ev.args.usdcOut) / 1e6,
        stock: type === "BUY" ? Number(ethers.formatEther(ev.args.stockOut)) : Number(ethers.formatEther(ev.args.stockIn)),
        price,
        tx: ev.transactionHash,
        block: ev.blockNumber,
        time: "",
      });
    };
    bought.forEach((e) => push(e, "BUY"));
    sold.forEach((e) => push(e, "SELL"));
    trades.sort((a, b) => b.block - a.block);
  } catch { /* events unavailable — feed stays empty */ }

  // Positions: on-chain balances + net cost basis from events.
  const positions: Position[] = [];
  for (const s of STOCKS) {
    const token = new ethers.Contract(s.address, ERC20_ABI, provider);
    const bal = Number(ethers.formatEther(await token.balanceOf(AGENT)));
    if (bal <= 0) continue;
    const buys = trades.filter((t) => t.type === "BUY" && t.symbol === s.symbol);
    const sells = trades.filter((t) => t.type === "SELL" && t.symbol === s.symbol);
    const netCost = buys.reduce((a, t) => a + t.usdc, 0) - sells.reduce((a, t) => a + t.usdc, 0);
    const netShares = buys.reduce((a, t) => a + t.stock, 0) - sells.reduce((a, t) => a + t.stock, 0);
    const avgEntry = netShares > 0 ? netCost / netShares : null;
    const price = stocks.find((x) => x.symbol === s.symbol)?.price ?? null;
    const valueUsd = price !== null ? bal * price : null;
    const pnlPct = avgEntry && price !== null ? ((price - avgEntry) / avgEntry) * 100 : null;
    positions.push({ symbol: s.symbol, ticker: s.ticker, amount: bal, avgEntry, price, valueUsd, pnlPct });
  }

  return {
    fetchedAt: Date.now(),
    blockNumber,
    agentEth: Number(ethers.formatEther(agentEth)),
    agentUsdc: Number(agentUsdc) / 1e6,
    vaultUsdc: Number(vaultUsdc) / 1e6,
    stocks,
    positions,
    trades: trades.slice(0, 20),
  };
}
