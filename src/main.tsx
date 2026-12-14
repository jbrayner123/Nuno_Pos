import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { enableDraggableWindows } from './utils/draggableWindows';
import { enableSpanishValidation } from './utils/formValidation';
import { enableNunoTooltips } from './utils/tooltips';
import { Dialogos } from './components/common/Dialogos';

enableDraggableWindows();
enableSpanishValidation();
enableNunoTooltips();

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <Dialogos />
  </>
);
