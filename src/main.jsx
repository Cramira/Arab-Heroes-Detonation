import { createRoot } from 'react-dom/client';
import '@fontsource/chakra-petch/400.css';
import '@fontsource/chakra-petch/500.css';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/chakra-petch/700.css';
import '@fontsource/changa/400.css';
import '@fontsource/changa/600.css';
import '@fontsource/changa/700.css';
import '@fontsource/changa/800.css';
import './styles/base.css';
import './styles/site.css';
import './styles/bracket.css';
import './styles/draw.css';
import './styles/staff.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);
