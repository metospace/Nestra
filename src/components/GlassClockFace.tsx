// Port of Atrium Desktop's ClockFace (widget_faces.cpp). See assets/Atrium-LICENSE.txt.
const hours = Array.from({ length: 12 }, (_, index) => {
  const hour = index + 1;
  const radians = (hour * 30 - 90) * Math.PI / 180;
  return { hour, x: 39 * Math.cos(radians), y: 39 * Math.sin(radians) };
});

function Hand({ angle, length }: { angle: number; length: number }) {
  return <g transform={`rotate(${angle})`} stroke="currentColor" strokeLinecap="round">
    <line y2="-8" strokeWidth="1.35" />
    <line y1="-8" y2={-length} strokeWidth="3.75" />
  </g>;
}

export default function GlassClockFace({ now }: { now: Date }) {
  const second = now.getSeconds();
  const minute = now.getMinutes() + second / 60;
  const hour = now.getHours() % 12 + minute / 60;
  return <svg className="glass-clock-face" viewBox="-52 -52 104 104" aria-hidden="true" focusable="false">
    <circle r="50" fill="var(--glass-clock-dial)" />
    <g fill="currentColor" textAnchor="middle" dominantBaseline="central" fontSize="10.5" fontWeight="600">
      {hours.map(tick => <text key={tick.hour} x={tick.x} y={tick.y}>{tick.hour}</text>)}
    </g>
    <Hand angle={hour * 30} length={26} />
    <Hand angle={minute * 6} length={40} />
    <circle r="2.75" fill="currentColor" />
    <g transform={`rotate(${second * 6})`} fill="#ff9238" stroke="#ff9238">
      <line y1="9" y2="-43" strokeLinecap="round" />
      <circle r="2" stroke="none" />
    </g>
    <circle r=".8" fill="var(--glass-clock-dial)" />
  </svg>;
}
