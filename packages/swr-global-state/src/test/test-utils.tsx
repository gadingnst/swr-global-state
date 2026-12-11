import React from 'react';
import { render, RenderOptions, RenderResult } from '@testing-library/react';
import { ReactElement } from 'react';
import { SWRConfig, type Cache } from 'swr';

/**
 * Wrapper with its own SWR cache. Pass the same `cache` to several renders
 * to make them share state, like components under one provider.
 */
export function createWrapper(cache: Cache = new Map()) {
  return function Wrapper({ children }: { children: React.ReactNode; }) {
    return (
      <SWRConfig value={{ provider: () => cache }}>
        {children}
      </SWRConfig>
    );
  };
}

export function customRender(
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>
): RenderResult {
  return render(ui, { wrapper: createWrapper(), ...options });
}

export function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

export * from '@testing-library/react';
