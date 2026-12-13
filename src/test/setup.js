import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { clearDataCache } from '../api/dataCache';
import { poller } from '../realtime/poller';
import { socketClient } from '../realtime/socketClient';

afterEach(() => {
  cleanup();
  clearDataCache();
  poller.reset();
  socketClient.resetForTests();
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// Polyfill matchMedia for jsdom ThemeContext and Framer Motion reducedMotion tests
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

// Polyfill scrollTo / scrollIntoView for jsdom
if (typeof window !== 'undefined') {
  window.scrollTo = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
}
