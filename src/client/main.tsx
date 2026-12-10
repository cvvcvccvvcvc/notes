import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import Home from '@/app/page';
import '@/app/globals.css';
import { restoreTheme } from '@/lib/theme';

const root = document.getElementById('root');
if (!root) throw new Error('Root element is missing');

restoreTheme();
createRoot(root).render(
  <StrictMode>
    <Home />
  </StrictMode>,
);
