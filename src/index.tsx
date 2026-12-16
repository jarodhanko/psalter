import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App, { openScore } from './App';
import { revisedPsalterBookId } from './domain/revisedPsalterIdentity';
import { loadRevisedSongbook } from './songbooks/registry';
import { PwaUpdatePrompt } from './features/pwa/PwaUpdatePrompt';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
function ViewerApp({ opening }: { opening: ReturnType<typeof openScore> }) {
  const [footerTarget, setFooterTarget] = React.useState<HTMLDivElement | null>(null);
  const [promptTarget, setPromptTarget] = React.useState<HTMLDivElement | null>(null);
  return <><App opening={opening} onUpdateFooterTarget={setFooterTarget} onUpdatePromptTarget={setPromptTarget}/><PwaUpdatePrompt footerTarget={footerTarget} promptTarget={promptTarget}/></>;
}
const showViewer = () => root.render(<React.StrictMode><ViewerApp opening={openScore()}/></React.StrictMode>);
if (new URLSearchParams(location.search).get('book') === revisedPsalterBookId) {
  // Continue to an explicit link warning if the requested local book fails to load.
  void loadRevisedSongbook().then(showViewer, showViewer);
} else showViewer();
