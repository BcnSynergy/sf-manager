import { act, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PageHeader } from './PageHeader';
import { useActionFocus } from './use-action-focus';

type Outcome = 'same' | 'replaced' | 'removed';

function finish(outcome: Outcome) {
  window.dispatchEvent(new CustomEvent('finish-action', { detail: outcome }));
}

// A page whose action disables its button until `finish` is called.

function Page() {
  const { headingRef, actionStarted, actionFinished } = useActionFocus();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>('same');
  useEffect(() => {
    function handleFinish(event: Event) {
      setBusy(false);
      setOutcome((event as CustomEvent<Outcome>).detail);
      actionFinished();
    }
    window.addEventListener('finish-action', handleFinish);
    return () => window.removeEventListener('finish-action', handleFinish);
  }, [actionFinished]);
  function start() {
    actionStarted();
    setBusy(true);
  }
  return (
    <>
      <PageHeader title="Community" headingRef={headingRef} />
      {outcome !== 'removed' &&
        (outcome === 'replaced' ? (
          <button type="button">Reactivate</button>
        ) : (
          <button type="button" disabled={busy} onClick={start}>
            Deactivate
          </button>
        ))}
      <a href="#other">Other</a>
    </>
  );
}

function startAction() {
  render(<Page />);
  const button = screen.getByRole('button', { name: 'Deactivate' });
  button.focus();
  act(() => button.click());
  expect(button).toBeDisabled();
}

describe('useActionFocus', () => {
  it('returns focus to the control once it is enabled again', () => {
    startAction();
    // What a browser does with a focused control that becomes disabled.
    (document.activeElement as HTMLElement).blur();

    act(() => finish('same'));

    expect(screen.getByRole('button', { name: 'Deactivate' })).toHaveFocus();
  });

  it('moves focus to the control that replaced it', () => {
    startAction();
    (document.activeElement as HTMLElement).blur();

    act(() => finish('replaced'));

    expect(screen.getByRole('button', { name: 'Reactivate' })).toHaveFocus();
  });

  it('moves focus to the heading, without scrolling, when the control is gone', () => {
    startAction();
    const heading = screen.getByRole('heading', { level: 1 });
    const focus = vi.spyOn(heading, 'focus');

    act(() => finish('removed'));

    expect(heading).toHaveFocus();
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  });

  it.each<Outcome>(['same', 'replaced', 'removed'])(
    'leaves a user who has moved elsewhere there (%s)',
    (outcome) => {
      startAction();
      screen.getByRole('link', { name: 'Other' }).focus();

      act(() => finish(outcome));

      expect(screen.getByRole('link', { name: 'Other' })).toHaveFocus();
    },
  );

  it('moves nothing when no control had focus at the start', () => {
    render(<Page />);
    act(() => screen.getByRole('button', { name: 'Deactivate' }).click());

    act(() => finish('removed'));

    expect(document.body).toHaveFocus();
  });
});
