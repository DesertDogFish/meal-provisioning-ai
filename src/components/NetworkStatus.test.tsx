/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';

let online = true;
const listeners: Array<(v: boolean) => void> = [];

vi.mock('../sync/NetworkMonitor', () => ({
  networkMonitor: {
    isOnline: () => online,
    subscribe: (cb: (v: boolean) => void) => {
      listeners.push(cb);
      return () => {
        const i = listeners.indexOf(cb);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
  },
}));

import NetworkStatus from './NetworkStatus';

describe('NetworkStatus', () => {
  beforeEach(() => {
    online = true;
    listeners.length = 0;
  });

  afterEach(() => {
    cleanup();
  });

  it('renders nothing when online', () => {
    render(<NetworkStatus />);
    expect(screen.queryByText(/Вы офлайн/i)).not.toBeInTheDocument();
  });

  it('shows offline banner when offline', () => {
    online = false;
    render(<NetworkStatus />);
    expect(screen.getByText(/Вы офлайн/i)).toBeInTheDocument();
  });

  it('reacts to network changes', () => {
    online = true;
    render(<NetworkStatus />);
    expect(screen.queryByText(/Вы офлайн/i)).not.toBeInTheDocument();
    act(() => { listeners.forEach((cb) => cb(false)); });
    expect(screen.getByText(/Вы офлайн/i)).toBeInTheDocument();
    act(() => { listeners.forEach((cb) => cb(true)); });
    expect(screen.queryByText(/Вы офлайн/i)).not.toBeInTheDocument();
  });
});
