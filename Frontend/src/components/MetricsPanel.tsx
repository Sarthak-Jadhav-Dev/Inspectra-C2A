"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { PulseDots } from "@/components/ui/pulse-dots-loader";
import { api } from "@/lib/api";
import type { EngineMetrics } from "@/lib/types";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${sec % 60}s`;
}

export function MetricsPanel() {
  const [metrics, setMetrics] = useState<EngineMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.engine.metrics();
      setMetrics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Engine metrics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      void load();
    }, 5_000);
    return () => clearInterval(id);
  }, [autoRefresh, load]);

  const effectiveMem = metrics?.cgroup
    ? {
        label: `Cloud RAM (cgroup ${metrics.cgroup.version})`,
        used: metrics.cgroup.usedBytes,
        limit: metrics.cgroup.limitBytes,
        pct: metrics.cgroup.usedPct,
      }
    : metrics
      ? {
          label: "Host RAM",
          used: metrics.host.usedMemBytes,
          limit: metrics.host.totalMemBytes,
          pct: metrics.host.usedMemPct,
        }
      : null;

  return (
    <section className="rounded-3xl bg-white border border-[#ebe9e4] overflow-hidden mb-8">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#ebe9e4] bg-[#fbfaf7]">
        <div>
          <h2 className="text-[15.5px] font-medium text-[#141414]">
            Engine resources (RAM & CPU)
          </h2>
          <p className="text-[12.5px] text-[#6f6e6a]">
            Live snapshot from <code className="font-mono">GET /api/engine/metrics</code>
            {metrics ? ` · ${metrics.host.platform}/${metrics.host.arch}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`rounded-full px-3 py-1.5 text-[12px] font-medium border cursor-pointer ${
              autoRefresh
                ? "bg-[#f0fdf4] border-[#bbf7d0] text-[#15803d]"
                : "bg-white border-[#ebe9e4] text-[#6f6e6a]"
            }`}
          >
            {autoRefresh ? "Live · 5s" : "Paused"}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-medium border border-[#ebe9e4] hover:bg-[#f1efea] cursor-pointer"
          >
            {loading ? (
              <PulseDots size="sm" label="Refreshing metrics" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="m-5 rounded-xl bg-[#fef2f2] border border-[#fecaca] px-4 py-2.5 text-[13px] text-[#b91c1c]">
          {error}
        </div>
      )}

      {!metrics && loading ? (
        <div className="px-6 py-10 flex justify-center">
          <PulseDots label="Sampling Engine RAM and CPU" />
        </div>
      ) : metrics ? (
        <div className="p-6 space-y-6">
          {/* Open hairline-divided metric strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="pt-3 border-t border-[#e2dfd9]">
              <div className="text-[12px] text-[#6f6e6a] mb-1">
                {effectiveMem?.label}
              </div>
              <div className="font-mono text-[22px] font-medium text-[#141414] tabular-nums">
                {effectiveMem ? `${effectiveMem.pct.toFixed(1)}%` : "—"}
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-[#f1efea] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    (effectiveMem?.pct ?? 0) >= 85
                      ? "bg-[#b91c1c]"
                      : (effectiveMem?.pct ?? 0) >= 70
                        ? "bg-[#c2410c]"
                        : "bg-[#15803d]"
                  }`}
                  style={{ width: `${Math.min(100, effectiveMem?.pct ?? 0)}%` }}
                />
              </div>
              <div className="mt-1.5 font-mono text-[11.5px] text-[#6f6e6a] tabular-nums">
                {effectiveMem
                  ? `${formatBytes(effectiveMem.used)} / ${formatBytes(effectiveMem.limit)}`
                  : ""}
              </div>
            </div>

            <div className="pt-3 border-t border-[#e2dfd9]">
              <div className="text-[12px] text-[#6f6e6a] mb-1">
                Engine process CPU & RSS
              </div>
              <div className="font-mono text-[22px] font-medium text-[#141414] tabular-nums">
                {metrics.process.cpuPct.toFixed(1)}%
              </div>
              <div className="mt-2 font-mono text-[11.5px] text-[#5c5a56] tabular-nums space-y-0.5">
                <div>RSS: {formatBytes(metrics.process.rssBytes)}</div>
                <div>
                  Heap: {formatBytes(metrics.process.heapUsedBytes)} /{" "}
                  {formatBytes(metrics.process.heapTotalBytes)}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#e2dfd9]">
              <div className="text-[12px] text-[#6f6e6a] mb-1">
                Load average & uptime
              </div>
              <div className="font-mono text-[22px] font-medium text-[#141414] tabular-nums">
                {metrics.host.loadAvg[0].toFixed(2)}
              </div>
              <div className="mt-2 font-mono text-[11.5px] text-[#5c5a56] tabular-nums space-y-0.5">
                <div>
                  1m/5m/15m: {metrics.host.loadAvg.join(" · ")} ({metrics.host.cpuCount}{" "}
                  cores)
                </div>
                <div>
                  Uptime: {formatUptime(metrics.process.uptimeSec)} · Sandboxes:{" "}
                  {metrics.sandboxes.activeCount}
                </div>
              </div>
            </div>
          </div>

          {/* Per-container docker stats */}
          {metrics.sandboxes.containers.length > 0 && (
            <div className="pt-5 border-t border-[#f1efea]">
              <h3 className="text-[13.5px] font-medium text-[#141414] mb-3">
                Running Docker sandbox containers ({metrics.sandboxes.containers.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="border-b border-[#f1efea] text-[11.5px] text-[#6f6e6a]">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Container</th>
                      <th className="py-2 px-3 font-medium">CPU</th>
                      <th className="py-2 px-3 font-medium">Memory</th>
                      <th className="py-2 px-3 font-medium">Net I/O</th>
                      <th className="py-2 pl-3 font-medium">PIDs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1efea] font-mono">
                    {metrics.sandboxes.containers.map((c) => (
                      <tr key={c.id || c.name}>
                        <td className="py-2.5 pr-4 text-[#141414]">{c.name}</td>
                        <td className="py-2.5 px-3 tabular-nums">{c.cpuPct}</td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {c.memUsage} ({c.memPct})
                        </td>
                        <td className="py-2.5 px-3 text-[#6f6e6a]">{c.netIO}</td>
                        <td className="py-2.5 pl-3 tabular-nums">{c.pids}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

export default MetricsPanel;
