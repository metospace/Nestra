import { createRoot } from 'react-dom/client';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import App from './App';
import { GlassMaterials } from './components/GlassMaterials';
import './style.css';
import './desktop/desktop.css';
import './components/glass.css';
document.body.dataset.window = getCurrentWebviewWindow().label;
createRoot(document.getElementById('app')!).render(<><GlassMaterials/><App /></>);
