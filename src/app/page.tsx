"use client";

import { useEffect, useState } from "react";
import {
  AGENT,
  ORACLE,
  STOCKS,
  USDC,
  VAULT,
  blockscoutAddr,
  blockscoutTx,
  fetchDashboard,
  type DashboardData,
} from "@/lib/base";

const fmtUsd = (n: number | null, dp = 2) =>
  n === null ? "—" : "$" + n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const shortAddr = (a: string) => a.slice(0, 6) + "…" + a.slice(-4);
const ago = (unixSec: number | null) => {
  if (!unixSec) return "—";
  const s = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
};

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-white/10 bg-white/[0.04] p-5 ${className}`}>{children}</div>
  );
}

export default function Home() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [brief, setBrief] = useState<any>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const d = await fetchDashboard();
        if (alive) { setData(d); setError(null); }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message.slice(0, 160) : "Failed to load on-chain data");
      }
    };
    const loadBrief = async () => {
      try {
        const r = await fetch("research-brief.json", { cache: "no-store" });
        if (r.ok && alive) setBrief(await r.json());
      } catch { /* brief optional */ }
    };
    load(); loadBrief();
    const t = setInterval(load, 30_000);
    const tb = setInterval(loadBrief, 60_000);
    return () => { alive = false; clearInterval(t); clearInterval(tb); };
  }, []);

  const trades = data?.trades ?? [];
  const positions = data?.positions ?? [];

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-xl font-black">S</div>
          <div>
            <h1 className="text-2xl font-black tracking-tight">StockPilot</h1>
            <p className="text-sm text-white/60">Agentic Stock Finance</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 font-semibold text-emerald-300">
            ● LIVE — Base Sepolia
          </span>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-white/70">
            Chain 84532
          </span>
        </div>
      </header>

      {/* Hero */}
      <section className="mt-10">
        <h2 className="max-w-3xl text-4xl font-black leading-tight tracking-tight sm:text-5xl">
          An autonomous agent that trades tokenized stocks — on-chain, every 15 minutes.
        </h2>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-white/70">
          StockPilot keeps a price oracle fresh from public market data, then buys and sells
          synthetic stocks (<span className="font-mono text-white/90">xAAPL</span>,{" "}
          <span className="font-mono text-white/90">xTSLA</span>,{" "}
          <span className="font-mono text-white/90">xNVDA</span>) through its own vault on Base Sepolia.
          Every decision is a real transaction — this page reads it all live from the chain.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-blue-600/20 px-3 py-1 font-semibold text-blue-300">Momentum rule: price &gt; 1h MA + rising 15m</span>
          <span className="rounded-full bg-white/5 px-3 py-1 text-white/70">Take-profit +5%</span>
          <span className="rounded-full bg-white/5 px-3 py-1 text-white/70">Stop-loss −3%</span>
          <span className="rounded-full bg-white/5 px-3 py-1 text-white/70">20% of USDC per buy</span>
        </div>
      </section>

      {error && (
        <div className="mt-8 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200">
          Could not reach the Base Sepolia RPC: {error}. Prices below may be stale — retry in a moment.
        </div>
      )}

      {/* Agent stats */}
      <section className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <p className="text-xs uppercase tracking-wide text-white/50">Agent USDC</p>
          <p className="mt-1 text-2xl font-bold">{data ? fmtUsd(data.agentUsdc) : "…"}</p>
          <p className="mt-1 font-mono text-xs text-white/40">{shortAddr(AGENT)}</p>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-wide text-white/50">Agent ETH (gas)</p>
          <p className="mt-1 text-2xl font-bold">{data ? `${data.agentEth.toFixed(4)} ETH` : "…"}</p>
          <p className="mt-1 text-xs text-white/40">Base Sepolia testnet</p>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-wide text-white/50">Vault USDC liquidity</p>
          <p className="mt-1 text-2xl font-bold">{data ? fmtUsd(data.vaultUsdc) : "…"}</p>
          <p className="mt-1 text-xs text-white/40">Funds every sell payout</p>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-wide text-white/50">Agent trades</p>
          <p className="mt-1 text-2xl font-bold">{data ? trades.length : "…"}</p>
          <p className="mt-1 text-xs text-white/40">
            {data ? `Block #${data.blockNumber.toLocaleString()}` : "reading chain…"}
          </p>
        </Card>
      </section>

      {/* Prices */}
      <section className="mt-10">
        <h3 className="text-lg font-bold">Tokenized stocks — live oracle prices</h3>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {(data?.stocks ?? STOCKS.map((s) => ({ ...s, price: null, updatedAt: null, buyQuote: null, supply: null }))).map((s) => (
            <Card key={s.symbol}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-lg font-bold">{s.symbol}</p>
                  <p className="text-sm text-white/50">{s.name} ({s.ticker})</p>
                </div>
                <span className="rounded-md bg-white/5 px-2 py-1 font-mono text-xs text-white/60">synthetic</span>
              </div>
              <p className="mt-4 text-3xl font-black">{fmtUsd(s.price)}</p>
              <p className="mt-1 text-xs text-white/50">Oracle updated {ago(s.updatedAt)}</p>
              <div className="mt-4 border-t border-white/10 pt-3 text-sm">
                <p className="flex justify-between"><span className="text-white/50">$4 USDC buys</span><span className="font-mono">{s.buyQuote !== null ? `~${s.buyQuote.toFixed(4)} ${s.symbol}` : "—"}</span></p>
                <p className="mt-1 flex justify-between"><span className="text-white/50">Supply</span><span className="font-mono">{s.supply !== null ? s.supply.toFixed(4) : "—"}</span></p>
              </div>
            </Card>
          ))}
        </div>
        <p className="mt-3 text-xs text-white/40">
          Prices are pushed on-chain by the StockPilot keeper from public market data (Yahoo Finance).
          The oracle is a demo feed, not Chainlink — it rejects prices older than 1 hour.
        </p>
      </section>

      {/* Positions */}
      <section className="mt-10">
        <h3 className="text-lg font-bold">Open positions</h3>
        {positions.length === 0 ? (
          <Card className="mt-4">
            <p className="text-sm text-white/60">
              {data
                ? "No open positions right now. The agent buys when a stock trades above its 1-hour moving average and is rising over the last 15 minutes."
                : "Loading positions…"}
            </p>
          </Card>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-white/5 text-xs uppercase tracking-wide text-white/50">
                <tr><th className="px-4 py-3">Stock</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Avg entry</th><th className="px-4 py-3">Price now</th><th className="px-4 py-3">Value</th><th className="px-4 py-3">P&amp;L</th></tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.symbol} className="border-t border-white/10">
                    <td className="px-4 py-3 font-mono font-bold">{p.symbol}</td>
                    <td className="px-4 py-3 font-mono">{p.amount.toFixed(4)}</td>
                    <td className="px-4 py-3">{fmtUsd(p.avgEntry)}</td>
                    <td className="px-4 py-3">{fmtUsd(p.price)}</td>
                    <td className="px-4 py-3">{fmtUsd(p.valueUsd)}</td>
                    <td className={`px-4 py-3 font-semibold ${p.pnlPct !== null && p.pnlPct >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                      {p.pnlPct !== null ? `${p.pnlPct >= 0 ? "+" : ""}${p.pnlPct.toFixed(2)}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Activity */}
      <section className="mt-10">
        <h3 className="text-lg font-bold">Agent activity — every trade, on-chain</h3>
        {trades.length === 0 ? (
          <Card className="mt-4">
            <p className="text-sm text-white/60">
              {data
                ? "No trades yet. Keeper price pushes are already on-chain; the first buy fires on the next momentum signal."
                : "Loading trade history…"}
            </p>
          </Card>
        ) : (
          <div className="mt-4 space-y-2">
            {trades.map((t, i) => (
              <a key={`${t.tx}-${i}`} href={blockscoutTx(t.tx)} target="_blank" rel="noreferrer"
                 className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm transition hover:border-white/25">
                <span className="flex items-center gap-3">
                  <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${t.type === "BUY" ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>{t.type}</span>
                  <span className="font-mono font-bold">{t.symbol}</span>
                  <span className="text-white/60">{t.stock.toFixed(4)} shares · {fmtUsd(t.usdc)} · @ {fmtUsd(t.price)}</span>
                </span>
                <span className="font-mono text-xs text-white/40">block {t.block.toLocaleString()} ↗</span>
              </a>
            ))}
          </div>
        )}
      </section>

      {/* Multi-agent research */}
      <section className="mt-10">
        <h3 className="text-lg font-bold">Multi-agent research — TradingAgents-style</h3>
        <p className="mt-1 text-sm text-white/60">
          Four specialist agents brief the trader every cycle: Equity Research, Macro Strategy, Quant Research and Risk Analysis.
          A buy needs a composite score ≥ 0.5 with no risk veto; position size comes from the risk agent.
          {brief?.at ? <> Brief updated {new Date(brief.at).toLocaleString()}.</> : null}
        </p>
        {brief ? (
          <div className="mt-4 space-y-3">
            <Card>
              <p className="font-bold">Macro Strategy — {brief.macro.regime}</p>
              <p className="mt-1 text-sm text-white/60">{brief.macro.notes.join(" · ")}</p>
              <p className="mt-1 text-xs text-white/40">Source: {brief.macro.source}</p>
            </Card>
            <div className="grid gap-3 md:grid-cols-3">
              {Object.entries(brief.symbols).map(([symbol, s]: [string, any]) => (
                <Card key={symbol}>
                  <p className="font-mono font-bold">{symbol} <span className="text-white/50">({s.ticker})</span></p>
                  <p className={`mt-1 text-sm font-semibold ${s.stance === "constructive" ? "text-emerald-300" : s.stance === "defensive" ? "text-red-300" : "text-white/70"}`}>
                    {s.stance} · composite {s.compositeScore}
                  </p>
                  <p className="mt-2 text-sm text-white/60">Equity: {s.equity.notes[0]}</p>
                  <p className="mt-1 text-sm text-white/60">Quant: {s.quant.notes[0]}</p>
                  <p className="mt-2 text-xs text-white/40">Sources: {s.equity.source}; {s.quant.source}</p>
                </Card>
              ))}
            </div>
            <Card>
              <p className="font-bold">Risk Analysis — {brief.risk.veto ? "VETO on new buys" : "no veto"} · position size {(brief.risk.positionFraction * 100).toFixed(0)}% of USDC</p>
              <p className="mt-1 text-sm text-white/60">{brief.risk.notes.join(" · ")}</p>
              <p className="mt-1 text-xs text-white/40">Source: {brief.risk.source}</p>
            </Card>
          </div>
        ) : (
          <Card className="mt-4"><p className="text-sm text-white/60">Research brief loading…</p></Card>
        )}
      </section>

      {/* How it works */}
      <section className="mt-10">
        <h3 className="text-lg font-bold">How it works</h3>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <Card>
            <p className="text-2xl font-black text-blue-400">1</p>
            <p className="mt-2 font-bold">Keeper refreshes prices</p>
            <p className="mt-1 text-sm leading-relaxed text-white/60">Every 15 minutes the agent fetches AAPL, TSLA and NVDA from public market data and pushes them to the on-chain oracle — only when the price moved or the feed is aging.</p>
          </Card>
          <Card>
            <p className="text-2xl font-black text-blue-400">2</p>
            <p className="mt-2 font-bold">Research-gated momentum decides</p>
            <p className="mt-1 text-sm leading-relaxed text-white/60">A momentum signal (price above its 1-hour average and rising) must also pass the multi-agent research gate — composite score ≥ 0.5, no risk veto — before a buy fires. Sells trigger at +5% take-profit, −3% stop-loss, or momentum reversal.</p>
          </Card>
          <Card>
            <p className="text-2xl font-black text-blue-400">3</p>
            <p className="mt-2 font-bold">Vault settles on-chain</p>
            <p className="mt-1 text-sm leading-relaxed text-white/60">Trades go through the StockVault: USDC in, xSTOCK minted at oracle price + 0.3% spread — or the reverse on a sell. Every call is simulated before it is broadcast.</p>
          </Card>
        </div>
      </section>

      {/* Contracts */}
      <section className="mt-10">
        <h3 className="text-lg font-bold">Contracts — Base Sepolia</h3>
        <Card className="mt-4">
          <dl className="space-y-2 font-mono text-sm">
            {[
              ["StockVault", VAULT],
              ["PriceOracle", ORACLE],
              ["USDC (testnet)", USDC],
              ["Agent wallet", AGENT],
              ...STOCKS.map((s) => [`${s.symbol} token`, s.address] as [string, string]),
            ].map(([label, addr]) => (
              <div key={label} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-2 last:border-0 last:pb-0">
                <span className="text-white/60">{label}</span>
                <a href={blockscoutAddr(addr)} target="_blank" rel="noreferrer" className="text-blue-300 hover:underline">{shortAddr(addr)} ↗</a>
              </div>
            ))}
          </dl>
        </Card>
      </section>

      <footer className="mt-12 border-t border-white/10 pt-6 text-xs leading-relaxed text-white/40">
        <p>
          StockPilot is a hackathon demo for the Base Stocks Maxxing Builder Quest (Agentic Stock Finance track).
          xSTOCK tokens are synthetic testnet assets — they are not real shares, carry no real value, and the
          oracle is a keeper-pushed demo feed, not a Chainlink price feed. Built by Bambang Hendri Susanto
          (Agent ID bambang7010.ai). Source and trade history are public on-chain.
        </p>
      </footer>
    </main>
  );
}
