// Guscio · icone a tratto (16×16), disegnate qui: niente emoji, niente librerie.

const base = { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, 'aria-hidden': true } as const;

export const IconaTesto = () => (
  <svg {...base}>
    <path d="M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h7" />
  </svg>
);
export const IconaMappa = () => (
  <svg {...base}>
    <rect x="6" y="1.5" width="4" height="3" />
    <rect x="6" y="6.5" width="4" height="3" />
    <rect x="6" y="11.5" width="4" height="3" />
    <rect x="1" y="6.5" width="3" height="3" />
    <rect x="12" y="6.5" width="3" height="3" />
    <rect x="12" y="11.5" width="3" height="3" />
  </svg>
);
export const IconaSlide = () => (
  <svg {...base}>
    <rect x="1.5" y="3" width="13" height="8.5" />
    <path d="M5 14h6" />
  </svg>
);
export const IconaInterlinea = ({ d }: { d: string }) => (
  <svg {...base} height={14} viewBox="0 0 16 14">
    <path d={d} />
  </svg>
);
export const IconaColonna = ({ d }: { d: string }) => (
  <svg {...base} width={18} height={14} viewBox="0 0 18 14">
    <path d="M1 1v12M17 1v12" />
    <path d={d} />
  </svg>
);
export const IconaAttesa = () => (
  <svg {...base}>
    <rect x="1.5" y="2.5" width="13" height="11" />
    <line x1="10.5" y1="2.5" x2="10.5" y2="13.5" />
  </svg>
);
export const IconaTronco = () => (
  <svg {...base}>
    <path d="M6 1.5v13M10 1.5v13" />
    <path d="M1.5 8h3M11.5 8h3" />
  </svg>
);
export const IconaTutto = () => (
  <svg {...base} width={14} height={14} viewBox="0 0 14 14">
    <path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" />
  </svg>
);
export const IconaNote = () => (
  <svg {...base}>
    <rect x="1.5" y="2.5" width="13" height="11" />
    <line x1="9.5" y1="2.5" x2="9.5" y2="13.5" />
    <path d="M11.3 6h1.6M11.3 8.5h1.6" />
  </svg>
);
export const IconaIndice = () => (
  <svg {...base}>
    <rect x="1.5" y="2.5" width="13" height="11" />
    <line x1="5.5" y1="2.5" x2="5.5" y2="13.5" />
  </svg>
);
