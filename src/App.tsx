import { MainScreen } from './mainScreen/MainScreen';

function App() {
  return (
    // PwaUpdatePrompt is rendered by MainScreen (inside its shortcut-hints
    // context, and first in the Tab order).
    <MainScreen />
  );
}

export default App;
