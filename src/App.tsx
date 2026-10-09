import { MainScreen } from './mainScreen/MainScreen';
import { DesktopInstallPanel } from './pwa/DesktopInstallPanel';
import { PwaUpdatePrompt } from './pwa/PwaUpdatePrompt';

function App() {
  return (
    <>
      <MainScreen />
      <PwaUpdatePrompt />
      <DesktopInstallPanel />
    </>
  );
}

export default App;
