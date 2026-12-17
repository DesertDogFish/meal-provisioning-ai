import { Navigate, Route, Routes } from 'react-router-dom';
import { Screen } from './components/Screen';
import { staticScreens } from './screens/registry';
import LegacyIndex from './legacy/LegacyIndex';
import LegacyCard from './legacy/LegacyCard';

export default function App() {
  return (
    <Routes>
      {Object.entries(staticScreens).map(([key, screen]) => (
        <Route key={key} path={screen.route} element={<Screen screen={screen} />} />
      ))}
      <Route path="/" element={<LegacyIndex />} />
      <Route path="/card" element={<LegacyCard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
