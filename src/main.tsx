import { createRoot } from 'react-dom/client';
import { App } from './guscio/App';
import { CSS_CARATTERI } from './motori/temi/caratteri';
import './guscio/stile.css';

const caratteri = document.createElement('style');
caratteri.textContent = CSS_CARATTERI;
document.head.append(caratteri);

createRoot(document.getElementById('radice')!).render(<App />);
