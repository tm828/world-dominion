import { useEffect, useState } from 'react';
import { loadWorldData, getWorld, hasWorld } from './sim/worldData';

type BootState = { phase: 'loading' } | { phase: 'error'; message: string } | { phase: 'ready' };

/**
 * Root component. Static world data (Natural Earth-derived GeoJSON, seed
 * snapshot, province graph) is loaded before any screen is shown.
 */
export default function App() {
  const [boot, setBoot] = useState<BootState>({ phase: hasWorld() ? 'ready' : 'loading' });

  useEffect(() => {
    let cancelled = false;
    if (hasWorld()) {
      setBoot({ phase: 'ready' });
      return;
    }
    loadWorldData()
      .then(() => {
        if (!cancelled) setBoot({ phase: 'ready' });
      })
      .catch((err: unknown) => {
        if (!cancelled) setBoot({ phase: 'error', message: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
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

  const world = getWorld();
  return (
    <div className="boot-screen">
      <div className="boot-kicker">COMMAND SYSTEM ONLINE</div>
      <h1 className="boot-title">WORLD DOMINION</h1>
      <p className="boot-sub">
        {world.seed.countries.length} countries · {world.seed.provinces.length.toLocaleString()} provinces · {world.cities.length.toLocaleString()} cities loaded
      </p>
      <p className="boot-note">Interface build in progress — the full command centre is being assembled.</p>
    </div>
  );
}
