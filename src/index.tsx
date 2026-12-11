import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { PwaUpdatePrompt } from './features/pwa/PwaUpdatePrompt';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
function ViewerApp() {
  const [footerTarget, setFooterTarget] = React.useState<HTMLDivElement | null>(null);
  const [promptTarget, setPromptTarget] = React.useState<HTMLDivElement | null>(null);
  return <><App onUpdateFooterTarget={setFooterTarget} onUpdatePromptTarget={setPromptTarget}/><PwaUpdatePrompt footerTarget={footerTarget} promptTarget={promptTarget}/></>;
}
root.render(<React.StrictMode><ViewerApp/></React.StrictMode>);
