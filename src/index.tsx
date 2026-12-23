/**
 * ============================================================================
 * src/index.tsx — Entry Point Aplikasi React
 * ============================================================================
 * Merender komponen utama App ke elemen #root pada index.html dan memuat
 * stylesheet global aplikasi.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* Tanpa transition, perubahan URL dan state (login, logout, checkout) tampil bersamaan. */}
    <BrowserRouter useTransitions={false}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
