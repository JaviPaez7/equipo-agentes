/**
 * A made-up run: the Orchestrator splits a request, Develop does the tasks and
 * Testing checks them. It leans 8°, like the cut in page.tsx.
 */
const AGENTS = [
  { name: "Orquestador", doing: "3 tareas repartidas", color: "#8b5cf6", ink: "#6d28d9", x: 226, y: 158, width: 330 },
  { name: "Develop", doing: "Edita styles.css", color: "#0ea5e9", ink: "#0369a1", x: 92, y: 306, width: 272 },
  { name: "Testing", doing: "12 comprobaciones", color: "#10b981", ink: "#047857", x: 392, y: 306, width: 272 },
];

const TASKS = [
  { title: "Botón de reserva en la cabecera", state: "Hecha", done: true },
  { title: "Precios con el IVA incluido", state: "Hecha", done: true },
  { title: "Menú en el móvil", state: "En pruebas", done: false },
];

/** Stacked rects instead of an SVG blur filter, which is very slow to paint at this size. */
function Shadow({ width, height, radius }: { width: number; height: number; radius: number }) {
  return Array.from({ length: 14 }, (_, i) => 3 * (14 - i)).map((spread) => (
    <rect
      key={spread}
      x={-spread}
      y={18 - spread}
      width={width + 2 * spread}
      height={height + 2 * spread}
      rx={radius + spread}
      fill="#000"
      opacity="0.022"
    />
  ));
}

export function LoginArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 800 800" preserveAspectRatio="xMinYMid slice" aria-hidden="true" className={className}>
      <circle cx="690" cy="110" r="190" fill="#8b5cf6" opacity=".28" />
      <circle cx="170" cy="700" r="210" fill="#0ea5e9" opacity=".22" />
      <circle cx="760" cy="720" r="190" fill="#10b981" opacity=".22" />
      <g transform="rotate(-8 400 400)">
        <g transform="translate(150 84)">
          <rect width="500" height="56" rx="28" fill="#3f3f46" />
          <text x="250" y="35" textAnchor="middle" fontSize="20" fontWeight="500" fill="#fafafa">
            «Añade reservas y arregla el menú»
          </text>
        </g>
        <path d="M400 140v18M320 270c0 22-90 14-90 36M452 270c0 22 76 14 76 36M356 360h34" fill="none" stroke="#a1a1aa" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
        {/* All the shadows first, so that no card casts one on its neighbour. */}
        {AGENTS.map((agent) => (
          <g key={agent.name} transform={`translate(${agent.x} ${agent.y})`}>
            <Shadow width={agent.width} height={112} radius={22} />
          </g>
        ))}
        {AGENTS.map((agent) => (
          <g key={agent.name} transform={`translate(${agent.x} ${agent.y})`}>
            <rect width={agent.width} height="112" rx="22" fill="#fff" />
            <circle cx="32" cy="38" r="9" fill={agent.color} />
            <text x="52" y="45" fontSize="22" fontWeight="600" fill={agent.ink}>
              {agent.name}
            </text>
            <text x="24" y="84" fontSize="19" fill="#3f3f46">
              {agent.doing}
            </text>
          </g>
        ))}
        <g transform="translate(92 456)">
          <Shadow width={572} height={256} radius={26} />
          <rect width="572" height="256" rx="26" fill="#fff" />
          {TASKS.map((task, i) => (
            <g key={task.title} transform={`translate(20 ${20 + i * 74})`}>
              <rect width="532" height="66" rx="14" fill={task.done ? "#fafafa" : "#ecfdf5"} stroke={task.done ? "#e4e4e7" : "#6ee7b7"} strokeWidth="1.5" />
              <circle cx="36" cy="33" r="15" fill={task.done ? "#10b981" : "#fff"} stroke="#10b981" strokeWidth="3" />
              {task.done && (
                <path d="m29 33 5 6 10-12" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              )}
              <text x="66" y="40" fontSize="20" fontWeight="500" fill="#18181b">
                {task.title}
              </text>
              <text x="512" y="39" textAnchor="end" fontSize="16" fontWeight="600" fill="#047857">
                {task.state}
              </text>
            </g>
          ))}
        </g>
      </g>
    </svg>
  );
}
