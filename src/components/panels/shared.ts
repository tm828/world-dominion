import { useCallback } from 'react';
import type { ActionResult, Country, GameState, PanelId } from '../../types';
import { useApp } from '../../store';

export interface PanelProps {
  game: GameState;
  c: Country;
  goTo: (panel: PanelId) => void;
}

export type ActFn = (fn: (g: GameState) => ActionResult | void) => void;

export function useAct(): ActFn {
  const sound = useApp((s) => s.sound);
  const showToast = useApp((s) => s.showToast);
  return useCallback(
    (fn: (g: GameState) => ActionResult | void) => {
      const g = useApp.getState().game;
      if (!g) return;
      const next = { ...g };
      const res = fn(next);
      useApp.setState({ game: next });
      if (res) {
        if (!res.ok) {
          showToast(res.message, false);
          sound('error');
        } else {
          sound('click');
        }
      }
    },
    [sound, showToast],
  );
}

export function fmtMonths(days: number): string {
  if (days < 45) return `${Math.max(0, Math.round(days))} days`;
  return `${(days / 30.4375).toFixed(1)} months`;
}

export function toneFor(value: number, thresholds: [number, number]): 'bad' | 'warn' | 'good' {
  if (value < thresholds[0]) return 'bad';
  if (value < thresholds[1]) return 'warn';
  return 'good';
}
