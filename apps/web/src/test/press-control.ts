import { fireEvent } from '@testing-library/react';

// Clicks a control as a keyboard user does: it has focus, and loses it if the
// action disables it at once. jsdom would leave focus on a disabled control;
// a browser drops it to the document body.
export function pressControl(control: HTMLElement): void {
  control.focus();
  fireEvent.click(control);
  if (control.matches(':disabled')) {
    control.blur();
  }
}
