"use client";
import { useEffect, useRef, useState } from "react";
import manifest from "../../public/decompiler/manifest.json";
import {
  validateResult,
  type DecompilationResult,
} from "../../public/decompiler/runtime.mjs";

export const DECOMPILER_VERSION =
  manifest.version + "+" + manifest.sha256.slice(0, 16);
export type DecompiledResult = DecompilationResult & { computeMs: number };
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
  const workerRef = useRef<Worker | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const key = hash + ":" + attempt;
  const current = state?.key === key ? state : undefined;
  const running = !current || current.status === "running";
  useEffect(() => {
    const runId = crypto.randomUUID(),
      started = performance.now();
    let timeout: ReturnType<typeof setTimeout>;
    let worker: Worker | null = null;
    const fail = (error: string) => {
      clearTimeout(timeout);
      clearInterval(clock);
      worker?.terminate();
      workerRef.current = null;
      setState({
        key,
        status: "error",
        stage: 0,
        completed: 0,
        total: 0,
        error,
      });
    };
    try {
      worker = new Worker(
        "/decompiler/worker.js?v=" + manifest.sha256.slice(0, 16),
        { type: "module" },
      );
      workerRef.current = worker;
      let firstMessage = true;
      worker.onmessage = ({ data }) => {
        if (data.runId !== runId || workerRef.current !== worker) return;
        if(firstMessage){setElapsed(0);firstMessage=false;}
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
          clearTimeout(timeout);
          clearInterval(clock);
          if (
            !validateResult(data.result, hash, DECOMPILER_VERSION) ||
            !Number.isFinite(data.result.computeMs)
          ) {
            fail(
              "The decompiler returned an inconsistent result. Retry the analysis.",
            );
            return;
          }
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
          worker?.terminate();
          workerRef.current = null;
        } else if (data.type === "error") {
          clearTimeout(timeout);
          fail(String(data.error));
        }
      };
      worker.onerror = () => {
        clearTimeout(timeout);
        fail(
          "The decompiler could not start or stopped unexpectedly. Retry, or inspect the deployed WASM.",
        );
        worker?.terminate();
      };
      const copy = bytes.slice().buffer;
      worker.postMessage(
        { runId, bytes: copy, hash, manifest, force: attempt > 0 },
        [copy],
      );
      timeout = setTimeout(() => {
        if(workerRef.current!==worker)return;
        worker?.terminate();
        fail(
          "Analysis stopped after 45 seconds. Loading or reconstruction took too long. Retry, or inspect the deployed WASM.",
        );
      }, 45000);
    } catch {
      queueMicrotask(() =>
        fail(
          "Local decompilation is unavailable in this browser. Inspect the deployed WASM instead.",
        ),
      );
    }
    const clock = setInterval(() => {
      if (!workerRef.current) {
        clearInterval(clock);
        return;
      }
      setElapsed(Math.max(0, performance.now() - started));
    }, 100);
    const stop = () => {
      clearInterval(clock);
      clearTimeout(timeout);
      worker?.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
    stopRef.current=stop;
    return ()=>{stop();if(stopRef.current===stop)stopRef.current=null;};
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
