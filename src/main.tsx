import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './styles.css';

const container = document.getElementById('root');
if (container === null) throw new Error('Brak elementu #root');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
