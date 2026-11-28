import React from 'react';
import ReactDOM from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import DesktopApp from './DesktopApp';
import './styles.css';
import './task-monitor.css';
import './desktop.css';

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><MotionConfig reducedMotion="user"><DesktopApp /></MotionConfig></React.StrictMode>);
