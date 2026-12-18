import { useEffect, useRef } from "react";

// A projected wire surface. Draw once per resize, outside the chart’s interaction path.
export function Wave() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    function paint() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        d = Math.min(devicePixelRatio, 2);
      canvas.width = w * d;
      canvas.height = h * d;
      const c = canvas.getContext("2d");
      if (!c) return;
      c.scale(d, d);
      let seed = 57;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < w * 0.55; i++) {
        c.fillStyle = "rgba(99,160,255," + random() * 0.72 + ")";
        c.beginPath();
        c.arc(random() * w, random() * h, random() * 1.25, 0, Math.PI * 2);
        c.fill();
      }
      for (let row = 0; row < 85; row++) {
        const z = row / 84;
        c.beginPath();
        for (let i = 0; i <= 450; i++) {
          const x = i / 450;
          const edge = Math.pow(Math.abs(x - 0.5) * 2, 1.3);
          const y =
            h *
            (0.72 -
              0.37 * edge +
              0.24 * z +
              (0.04 + 0.12 * edge) * Math.sin(11 * x + 2.9 * z - 1.6) +
              0.065 * Math.cos(23 * x - 4 * z) +
              0.045 * Math.sin(16 * x + z * 2));
          c.lineTo(x * w, y);
          if (i % 3 === 0) {
            const size = random() > 0.981 ? 2.7 : 1.05;
            c.fillStyle = "rgba(110,183,255," + (0.34 + random() * 0.61) + ")";
            c.fillRect(x * w, y, size, size);
          }
        }
        c.lineWidth = 0.72;
        c.strokeStyle =
          "rgba(43,115,255," +
          (0.22 + 0.46 * Math.pow(Math.sin(z * 9), 8)) +
          ")";
        c.stroke();
      }
    }
    const obs = new ResizeObserver(paint);
    obs.observe(canvas);
    return () => obs.disconnect();
  }, []);
  return <canvas aria-hidden="true" className="wave" ref={ref} />;
}
