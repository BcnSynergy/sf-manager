import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PageHeader } from './PageHeader';
import { useHeadingFocus } from './use-heading-focus';

function Page() {
  const { headingRef, focusHeading } = useHeadingFocus();
  return (
    <>
      <PageHeader title="Communities" headingRef={headingRef} />
      <button type="button" onClick={focusHeading}>
        Delete
      </button>
    </>
  );
}

it('moves focus to the page heading without scrolling to it', () => {
  render(<Page />);
  const heading = screen.getByRole('heading', { level: 1 });
  const focus = vi.spyOn(heading, 'focus');

  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

  expect(heading).toHaveFocus();
  expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
});
