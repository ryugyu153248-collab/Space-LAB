import React from 'react';
import ReactDOM from 'react-dom/client';
import '../index.css';
import { PartsPage } from './PartsPage';

document.documentElement.style.height = 'auto'; document.body.style.overflow = 'auto'; document.body.style.height = 'auto';
const root = document.getElementById('root')!; root.style.height = 'auto'; root.style.minHeight = '100%';
ReactDOM.createRoot(root).render(<React.StrictMode><PartsPage /></React.StrictMode>);
