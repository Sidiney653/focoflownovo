const CONFETTI_COLORS = ["#FF7A2F", "#FF3D77", "#A855F7", "#38BDF8", "#34D399", "#FBBF24"];

/**
 * Chuva de confete igual à da prévia ao aprovar uma oferta: 26 pedaços,
 * cores vibrantes, voando para os lados e para cima, removidos após 1,1s.
 * O container precisa ter position: relative (o card da oferta já tem).
 * Com prefers-reduced-motion, não faz nada.
 */
export function burstConfetti(container: HTMLElement) {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const originX = container.clientWidth / 2;
  const originY = 24;
  for (let i = 0; i < 26; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.left = `${originX}px`;
    piece.style.top = `${originY}px`;
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    piece.style.setProperty("--dx", `${Math.round(Math.random() * 200 - 100)}px`);
    piece.style.setProperty("--dy", `${Math.round(-40 - Math.random() * 110)}px`);
    piece.style.setProperty("--rot", `${Math.round(Math.random() * 540 - 270)}deg`);
    container.appendChild(piece);
    window.setTimeout(() => piece.remove(), 1100);
  }
}
