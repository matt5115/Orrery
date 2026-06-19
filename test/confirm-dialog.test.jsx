import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommandDialog, PreflightDialog } from '../web/src/components/ConfirmDialog.jsx';

vi.mock('../web/src/api.js', () => ({
  ConfirmRequired: class ConfirmRequired extends Error {},
}));

const noop = () => {};
const readyPreview = {
  kind: 'preflight',
  canLaunch: true,
  loop: 'daily-health-check',
  projectName: 'Sample Project',
  cadence: 'daily 07:00',
  nextRun: '2026-06-16T14:00:00.000Z',
  runtime: 'launchd',
  agent: 'claude-code',
  model: 'haiku',
  risk: 'draft-local',
  allowedReads: ['read the project database'],
  allowedWrites: ['write TRIAGE.md'],
  neverList: ['never mutate production data'],
  latestRehearsal: { status: 'ok', ts: '2026-06-16T13:00:00.000Z', secs: 18 },
  scheduleCommand: 'cp plist -> ~/Library/LaunchAgents && launchctl load',
  detail: '<plist />',
  blockingIssues: [],
};

describe('ConfirmDialog preflight rendering', () => {
  it('renders a ready preflight with launch copy and raw details', () => {
    const html = renderToStaticMarkup(<PreflightDialog preview={readyPreview} onCancel={noop} onPrimary={noop} />);

    expect(html).toContain('READY TO LAUNCH');
    expect(html).toContain('Launch into orbit');
    expect(html).toContain('preflight passed');
    expect(html).toContain('Raw command and plist');
    expect(html).toContain('cp plist');
  });

  it('renders a blocked preflight with rehearsal copy', () => {
    const html = renderToStaticMarkup(<PreflightDialog preview={{ ...readyPreview, canLaunch: false, blockingIssues: ['Run a one-time check first.'], latestRehearsal: null }} onCancel={noop} onPrimary={noop} />);

    expect(html).toContain('NOT READY');
    expect(html).toContain('Run one-time check first');
    expect(html).toContain('Run a one-time check first.');
    expect(html).toContain('none yet');
  });

  it('keeps legacy previews on the raw command confirmation', () => {
    const html = renderToStaticMarkup(<CommandDialog preview={{ summary: 'Stop orbit', detail: 'launchctl unload plist' }} onCancel={noop} onAuthorize={noop} />);

    expect(html).toContain('Stop orbit');
    expect(html).toContain('Orrery will run exactly this');
    expect(html).toContain('Authorize');
  });
});
