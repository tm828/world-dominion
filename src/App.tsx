import { useEffect, useState } from 'react';
import { loadWorldData, hasWorld } from './sim/worldData';
import { initPersistence } from './db/persistence';
import { useApp } from './store';
import MainMenuScreen from './components/MainMenuScreen';
import NewGameScreen from './components/NewGameScreen';
import GameScreen from './components/GameScreen';
import { CreditsScreen, LoadScreen, SettingsScreen, TutorialScreen } from './components/MiscScreens';
import { Toast } from './components/GameModals';

type BootState = { phase: 'loading' } | { phase: 'error'; message: string } | { phase: 'ready' };

/**
 * Root component. Static world data (Natural Earth-derived GeoJSON, seed
 * snapshot, province graph) is loaded before any screen is shown.
 */
export default function App() {
  const [boot, setBoot] = useState<BootState>({ phase: hasWorld() ? 'ready' : 'loading' });
  const screen = useApp((s) => s.screen);

  useEffect(() => {
    let cancelled = false;
    if (hasWorld()) {
      setBoot({ phase: 'ready' });
      void initPersistence();
      return;
    }
    loadWorldData()
      .then(() => {
        if (cancelled) return;
        setBoot({ phase: 'ready' });
        void initPersistence();
      })
      .catch((err: unknown) => {
        if (!cancelled) setBoot({ phase: 'error', message: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useApp.getState();
      if (st.screen !== 'game' || !st.game) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === 'Escape') {
        if (st.modal) st.setModal(null);
      }
      if (e.key === 'm' || e.key === 'M') st.toggleRight();
      if (e.key === 'b' || e.key === 'B') st.toggleBottom();
      if (e.key === 'l' || e.key === 'L') st.toggleLeft();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (boot.phase === 'loading') {
    return (
      <div className="boot-screen">
        <div className="boot-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <h1 className="boot-title">WORLD DOMINION</h1>
        <p className="boot-sub">Loading strategic world data…</p>
        <p className="boot-note">258 countries · 4,603 provinces · offline vector map</p>
      </div>
    );
  }

  if (boot.phase === 'error') {
    return (
      <div className="boot-screen">
        <h1 className="boot-title">WORLD DOMINION</h1>
        <p className="boot-error">Failed to load world data: {boot.message}</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <>
      {screen === 'menu' && <MainMenuScreen />}
      {screen === 'newgame' && <NewGameScreen />}
      {screen === 'load' && <LoadScreen />}
      {screen === 'settings' && <SettingsScreen />}
      {screen === 'credits' && <CreditsScreen />}
      {screen === 'tutorial' && <TutorialScreen />}
      {screen === 'game' && <GameScreen />}
      {screen !== 'game' && <Toast />}
    </>
  );
}
