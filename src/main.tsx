import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './game.css';
import './petal.css';
import './storybook.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
