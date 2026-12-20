import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { startInstallTelemetry } from './lib/installTelemetry';

startInstallTelemetry();

createRoot(document.getElementById('root')!).render(<App />);
