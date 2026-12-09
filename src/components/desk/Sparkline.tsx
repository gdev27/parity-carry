export default function Sparkline({ points }: { points: { timeMs: number; annualized: number }[] }) {
  if (points.length < 2) return null;
  const width = 220;
  const height = 44;
  const values = points.map((point) => point.annualized);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max === min ? 1 : max - min;
  const line = points
    .map((point, index) => {
      const x = (index / (points.length - 1)) * width;
      const y = max === min ? height / 2 : height - 4 - ((point.annualized - min) / span) * (height - 8);
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Funding over the last day">
      <path d={line} />
    </svg>
  );
}
