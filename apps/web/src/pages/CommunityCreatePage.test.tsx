import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import '../i18n';
import { expectAlertFollowsLanguage } from '../test/expect-alert-follows-language';
import { ApiError } from '../api/client';
import { pressControl } from '../test/press-control';
import * as communityApi from '../api/community';
import { CommunityCreatePage } from './CommunityCreatePage';

vi.mock('../api/community');

const mockedCreateCommunity = vi.mocked(communityApi.createCommunity);

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/communities/new']}>
      <Routes>
        <Route path="/communities/new" element={<CommunityCreatePage />} />
        <Route path="/communities" element={<div data-testid="communities-list-sentinel" />} />
      </Routes>
    </MemoryRouter>,
  );
}

const VALID_NAME = 'Sunset Towers';
const VALID_ADDRESS = '123 Main St';

describe('CommunityCreatePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks submission client-side and shows a validation error when a required field is empty', async () => {
    renderPage();

    fireEvent.change(screen.getByTestId('community-create-name'), { target: { value: '' } });
    fireEvent.change(screen.getByTestId('community-create-address'), {
      target: { value: VALID_ADDRESS },
    });
    fireEvent.click(screen.getByTestId('community-create-submit'));

    expect(await screen.findByTestId('community-create-error')).toBeInTheDocument();
    expect(mockedCreateCommunity).not.toHaveBeenCalled();
  });

  // EN-76: the handler clears the error and sets the same text again in
  // one tick; the alert must still be a new element so it is announced.
  it('announces the validation error again when the same invalid form is submitted again', async () => {
    renderPage();

    fireEvent.change(screen.getByTestId('community-create-name'), { target: { value: '' } });
    fireEvent.change(screen.getByTestId('community-create-address'), {
      target: { value: VALID_ADDRESS },
    });
    fireEvent.click(screen.getByTestId('community-create-submit'));

    const first = await screen.findByTestId('community-create-error');
    fireEvent.click(screen.getByTestId('community-create-submit'));

    const second = screen.getByTestId('community-create-error');
    expect(second).toHaveTextContent(first.textContent ?? '');
    expect(second).not.toBe(first);
  });

  // EN-203: the alert stores the i18n key, so it follows a language switch.
  it('shows the validation error in the new language after a language switch', async () => {
    renderPage();

    fireEvent.change(screen.getByTestId('community-create-name'), { target: { value: '' } });
    fireEvent.change(screen.getByTestId('community-create-address'), {
      target: { value: VALID_ADDRESS },
    });
    fireEvent.click(screen.getByTestId('community-create-submit'));

    await screen.findByTestId('community-create-error');

    await expectAlertFollowsLanguage('community-create-error', 'community.create.validationError');
  });

  it('renders locale options through the locale label map, not the raw enum value', () => {
    renderPage();

    const select = screen.getByTestId('community-create-locale');
    expect(select).toHaveTextContent('English');
    expect(select).toHaveTextContent('Spanish');
    expect(select).toHaveTextContent('Catalan');
  });

  it('navigates to the communities list without a manual reload on a valid submission', async () => {
    mockedCreateCommunity.mockResolvedValue({
      id: 'community-3',
      name: VALID_NAME,
      address: VALID_ADDRESS,
      locale: 'en',
    });
    renderPage();

    fireEvent.change(screen.getByTestId('community-create-name'), {
      target: { value: VALID_NAME },
    });
    fireEvent.change(screen.getByTestId('community-create-address'), {
      target: { value: VALID_ADDRESS },
    });
    fireEvent.change(screen.getByTestId('community-create-locale'), {
      target: { value: 'es' },
    });
    fireEvent.click(screen.getByTestId('community-create-submit'));

    await waitFor(() =>
      expect(mockedCreateCommunity).toHaveBeenCalledWith({
        name: VALID_NAME,
        address: VALID_ADDRESS,
        locale: 'es',
      }),
    );
    expect(await screen.findByTestId('communities-list-sentinel')).toBeInTheDocument();
  });

  it('shows a mapped error message (not English server prose) when the server rejects the request', async () => {
    mockedCreateCommunity.mockRejectedValue(new ApiError(400));
    renderPage();

    fireEvent.change(screen.getByTestId('community-create-name'), {
      target: { value: VALID_NAME },
    });
    fireEvent.change(screen.getByTestId('community-create-address'), {
      target: { value: VALID_ADDRESS },
    });
    pressControl(screen.getByTestId('community-create-submit'));

    expect(await screen.findByTestId('community-create-error')).toBeInTheDocument();
    expect(screen.queryByTestId('communities-list-sentinel')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('community-create-submit')).toHaveFocus());
  });

  // EN-209: the alert stores the i18n key, so it follows a language switch.
  it('shows the API error in the new language after a language switch', async () => {
    mockedCreateCommunity.mockRejectedValue(new ApiError(400));
    renderPage();

    fireEvent.change(screen.getByTestId('community-create-name'), {
      target: { value: VALID_NAME },
    });
    fireEvent.change(screen.getByTestId('community-create-address'), {
      target: { value: VALID_ADDRESS },
    });
    fireEvent.click(screen.getByTestId('community-create-submit'));

    await screen.findByTestId('community-create-error');

    await expectAlertFollowsLanguage('community-create-error', 'community.error.invalidDetails');
  });

  describe('design system', () => {
    it('renders the form under a page header, one field group per label and control', () => {
      renderPage();

      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
      const submit = screen.getByTestId('community-create-submit');
      expect(submit.closest('form')).toHaveClass('sf-form');
      for (const field of ['name', 'address', 'locale']) {
        const control = screen.getByTestId(`community-create-${field}`);
        const group = control.parentElement;
        expect(group).toHaveClass('sf-field');
        expect(group?.querySelector(`label[for="${control.id}"]`)).not.toBeNull();
      }
    });

    it('renders the submit as the primary action', () => {
      renderPage();

      const submit = screen.getByTestId('community-create-submit');
      expect(submit).toHaveClass('sf-btn', 'sf-btn-primary');
      expect(submit.parentElement).toHaveClass('sf-actions');
    });

    it('shows the form error as a danger alert', async () => {
      renderPage();

      fireEvent.click(screen.getByTestId('community-create-submit'));

      const error = await screen.findByTestId('community-create-error');
      expect(error).toHaveClass('sf-alert', 'sf-alert-danger');
      expect(error).toHaveAttribute('role', 'alert');
    });
  });
});
