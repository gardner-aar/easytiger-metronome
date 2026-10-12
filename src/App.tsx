import { Wordmark } from './brand/Wordmark';
import { MainScreen } from './mainScreen/MainScreen';
import { DesktopInstallPanel } from './pwa/DesktopInstallPanel';
import { PwaUpdatePrompt } from './pwa/PwaUpdatePrompt';

function App() {
  return (
    <>
      <MainScreen />
      <PwaUpdatePrompt />
      <DesktopInstallPanel />
      <Wordmark className="desktop-wordmark" />
    </>
  );
}

export default App;
