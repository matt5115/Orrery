import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import Orrery from '../web/src/components/Orrery.jsx';

const baseLoop = {
  project: 'p',
  projectName: 'Project',
  name: 'loop',
  spec: { risk: 'read-only', cadence: 'manual' },
  cadenceModel: { periodMs: null },
  nextRuns: [],
  disabled: false,
  scheduler: { loaded: false },
  trust: {},
  lastRuns: [],
};

describe('Orrery lifecycle visuals', () => {
  it('renders complete finite, ongoing heartbeat, and running comet cues', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Orrery
          loops={[
            { ...baseLoop, name: 'done-loop', lifecycle: { goalType: 'finite', status: 'complete', progress: { current: 1, total: 1 } } },
            { ...baseLoop, name: 'pulse-loop', lifecycle: { goalType: 'ongoing', status: 'healthy' }, scheduler: { loaded: true } },
            { ...baseLoop, name: 'run-loop', lifecycle: { goalType: 'finite', status: 'running' }, activeRun: { runId: 'r_1' } },
          ]}
          selectedKey="p:run-loop"
          width={500}
          height={360}
        />
      </MemoryRouter>
    );

    expect(html).toContain('DONE');
    expect(html).toContain('heartbeat');
    expect(html).toContain('comet');
    expect(html).toContain('run-loop');
  });
});
