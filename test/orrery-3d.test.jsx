import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Orrery3D from '../web/src/components/Orrery3D.jsx';

const baseLoop = {
  project: 'sample-app',
  projectName: 'sample-app',
  name: 'ui-parity-check',
  spec: { risk: 'draft-pr', cadence: 'manual' },
  cadenceModel: { periodMs: null },
  nextRuns: [],
  disabled: false,
  scheduler: { loaded: false },
  trust: {},
  lastRuns: [],
  lifecycle: {
    goalType: 'finite',
    status: 'progress',
    mission: 'Make the native app match the production web app',
    progress: { current: 2, total: 5 },
  },
};

describe('Orrery3D', () => {
  it('renders the interactive sky shell and selected mission card', () => {
    const html = renderToStaticMarkup(
      <Orrery3D
        loops={[baseLoop]}
        selectedKey="sample-app:ui-parity-check"
        mode="review"
        effectiveT={0.5}
        statusAt={() => 'progress'}
      />
    );

    expect(html).toContain('Interactive 3D fleet orrery');
    expect(html).toContain('FLIGHT RECORDER REVIEW');
    expect(html).toContain('ui-parity-check');
    expect(html).toContain('SPIN');
  });
});
