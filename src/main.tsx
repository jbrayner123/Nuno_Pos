import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { enableDraggableWindows } from './utils/draggableWindows';
import { enableSpanishValidation } from './utils/formValidation';

enableDraggableWindows();
enableSpanishValidation();

createRoot(document.getElementById('root')!).render(<App />);
