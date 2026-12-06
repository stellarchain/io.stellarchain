"use client";
import { reportWorkflowFailure } from "@/lib/browser-monitoring";
import { useEffect, useRef, useState } from "react";
import manifest from "../../public/decompiler/manifest.json";
import {
  validateResult,
  type DecompilationResult,
} from "../../public/decompiler/runtime.mjs";

const DECOMPILER_VERSION =
  manifest.version + "+" + manifest.sha256.slice(0, 16);
type DecompiledResult = DecompilationResult & { computeMs: number };
interface State {
  key: string;
  status: "running" | "done" | "error" | "cancelled";
  stage: number;
  completed: number;
  total: number;
  result?: DecompiledResult;
  cached?: boolean;
  error?: string;
}
export function useContractDecompiler(bytes: Uint8Array, hash: string) {
  const [attempt, restart] = useState(0),
    [state, setState] = useState<State>();
  const [elapsed, setElapsed] = useState(0);
  const stopRef = useRef<(() => void) | null>(null);
  const key = hash + ":" + attempt;
  const current = state?.key === key ? state : undefined;
  const running = !current || current.status === "running";
  useEffect(() => {
    const started = performance.now();
    const pathname = window.location.pathname;
    let active = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let clock: ReturnType<typeof setInterval> | undefined;
    let worker: Worker | undefined;
    const stop = () => {
      if (!active) return;
      active = false;
      clearTimeout(timeout);
      clearInterval(clock);
      if (worker) {
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
      }
    };
    const fail = (stage: "startup" | "processing" | "timeout" | "invalid_result", error: string) => {
      if (!active) return;
      stop();
      if (window.location.pathname === pathname) {
        reportWorkflowFailure("decompiler", stage, performance.now() - started);
      }
      setState({
        key,
        status: "error",
        stage: 0,
        completed: 0,
        total: 0,
        error,
      });
    };
    stopRef.current = stop;
    try {
      const runId = crypto.randomUUID();
      worker = new Worker(
        "/decompiler/worker.js?v=" + manifest.sha256.slice(0, 16),
        { type: "module" },
      );
      let firstMessage = true;
      worker.onmessage = ({ data }) => {
        if (!active || data?.runId !== runId) return;
        if (firstMessage) {
          setElapsed(0);
          firstMessage = false;
        }
        if (
          data.type === "progress" &&
          Number.isInteger(data.stage) &&
          data.stage >= 0 &&
          data.stage <= 5
        )
          setState({
            key,
            status: "running",
            stage: data.stage,
            completed: Number(data.completed) || 0,
            total: Number(data.total) || 0,
          });
        else if (data.type === "result") {
          if (
            !validateResult(data.result, hash, DECOMPILER_VERSION) ||
            !Number.isFinite(data.result.computeMs)
          ) {
            fail(
              "invalid_result",
              "The decompiler returned an inconsistent result. Retry the analysis.",
            );
            return;
          }
          stop();
          setState({
            key,
            status: "done",
            stage: 6,
            completed: 0,
            total: 0,
            result: data.result as DecompiledResult,
            cached: data.cached === true,
          });
          setElapsed(performance.now() - started);
        } else if (data.type === "error") {
          fail("processing", String(data.error));
        }
      };
      worker.onerror = () =>
        fail(
          firstMessage ? "startup" : "processing",
          "The decompiler could not start or stopped unexpectedly. Retry, or inspect the deployed WASM.",
        );
      const copy = bytes.slice().buffer;
      worker.postMessage(
        { runId, bytes: copy, hash, manifest, force: attempt > 0 },
        [copy],
      );
      timeout = setTimeout(() => {
        fail(
          "timeout",
          "Analysis stopped after 45 seconds. Loading or reconstruction took too long. Retry, or inspect the deployed WASM.",
        );
      }, 45000);
      clock = setInterval(() => {
        if (active) setElapsed(Math.max(0, performance.now() - started));
      }, 100);
    } catch {
      queueMicrotask(() =>
        fail(
          "startup",
          "Local decompilation is unavailable in this browser. Inspect the deployed WASM instead.",
        ),
      );
    }
    return () => {
      stop();
      if (stopRef.current === stop) stopRef.current = null;
    };
  }, [bytes, hash, key, attempt]);
  return {
    state: current,
    running,
    elapsed,
    restart: () => restart((n) => n + 1),
    cancel: () => {
      stopRef.current?.();
      setState({ key, status: "cancelled", stage: 0, completed: 0, total: 0 });
    },
  };
}
