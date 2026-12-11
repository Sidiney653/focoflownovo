"use client";

import { useEffect, useRef, useState } from "react";

interface CountUpProps {
  /** Valor final. */
  value: number;
  /** Formata o valor durante e após a contagem (ex.: moeda). Padrão: inteiro. */
  format?: (n: number) => string;
  /** Duração em ms — igual à prévia: 850ms. */
  duration?: number;
  className?: string;
}

/**
 * Conta de 0 até `value` com easeOutCubic, igual à contagem dos números
 * dos cards da prévia (850ms, requestAnimationFrame).
 * Com prefers-reduced-motion, mostra o valor final direto, sem animar.
 */
export function CountUp({ value, format, duration = 850, className }: CountUpProps) {
  const fmt = (n: number) => (format ? format(n) : String(Math.round(n)));
  const [display, setDisplay] = useState(() => fmt(0));
  const rafRef = useRef(0);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(fmt(value));
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(fmt(value * eased));
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration]);

  return (
    <span className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {display}
    </span>
  );
}
