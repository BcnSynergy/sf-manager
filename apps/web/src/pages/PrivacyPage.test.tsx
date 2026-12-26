import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '../i18n';
import { PrivacyNoticeContext, type PrivacyNoticeState } from '../privacy/privacy-notice-context';
import { NOTICE } from '../privacy/test-support/notice';
import { PrivacyPage } from './PrivacyPage';

function renderPage(notice: PrivacyNoticeState) {
  return render(
    <PrivacyNoticeContext.Provider value={notice}>
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>
    </PrivacyNoticeContext.Provider>,
  );
}

const text = () => screen.getByTestId('privacy-notice').textContent;

// TD-62 (spec `privacy-notice`, "Privacy Notice Page (Web)").
describe('PrivacyPage', () => {
  afterEach(async () => {
    await act(() => i18n.changeLanguage('en'));
  });

  it('shows every section with the installation details', () => {
    renderPage(NOTICE);

    expect(screen.getByRole('heading', { level: 1, name: 'Privacy notice' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Who is responsible',
      'What data we process and where it comes from',
      'Why we use it and on which legal basis',
      'How long we keep it',
      'Who can see it',
      'Your rights',
      'Cookies',
      'Automated decisions',
    ]);
    for (const detail of [
      'Example Org SL, tax ID B00000000, at Example street 1, Barcelona,',
      'Contact: privacy@example.com.',
      'performance of the contract',
      'compliance with a legal obligation',
      'up to 12 months after it is deactivated',
      'does not erase its data automatically',
      'and their photos: 6 years.',
      'ends after 8 hours without using the app and, at most, 7 days after',
      'Draft reviews, with their photos: until you complete or discard them, or your account data is erased.',
      'Attempt counters: they stop counting when the limit ends and are deleted as later attempts happen.',
      'operating logs. Also counters that limit attempts to sign in, renew the session and reset the password, which are stored under a code instead of your email or IP address.',
      'show the name or email of the person who performed the review',
      'until you close the tab, the scroll position',
      'Backups: 14 days.',
      'Operating logs: 30 days.',
      'Hosting: Example Hosting.',
      'Email delivery: Example Mail.',
      'We do not transfer your data outside the European Union.',
      'Last updated: December 25, 2026.',
    ]) {
      expect(text()).toContain(detail);
    }
    expect(screen.getByRole('link', { name: 'www.aepd.es' })).toHaveAttribute(
      'href',
      'https://www.aepd.es',
    );
    expect(text()).not.toContain('Data protection officer');
    expect(text()).not.toContain('Backups: Example');
  });

  it('shows the optional details and the other legal choices', () => {
    renderPage({
      ...NOTICE,
      controller: { ...NOTICE.controller, dpoEmail: 'dpo@example.com' },
      providers: { ...NOTICE.providers, backup: 'Example Backup' },
      accountBasis: 'legitimate-interest',
      reviewBasis: 'legitimate-interest',
      transfers: 'standard-clauses',
      session: { idleMinutes: 90, maxMinutes: 1440 },
    });

    for (const detail of [
      'Data protection officer: dpo@example.com.',
      'Backups: Example Backup.',
      'interest in organizing maintenance',
      'interest in proving that the reviews were performed',
      'standard contractual clauses',
      'ends after 90 minutes without using the app and, at most, 1 day after',
    ]) {
      expect(text()).toContain(detail);
    }
  });

  it.each([
    [
      'es',
      [
        'hasta 12 meses después',
        'Desactivar la cuenta no borra sus datos automáticamente.',
        'al menos cinco años',
        'Borradores de revisión, con sus fotos: hasta que los completes',
        'Contadores de intentos: dejan de contar cuando termina el límite y se borran con los intentos posteriores.',
        'registros de funcionamiento. También contadores que limitan los intentos de acceso, de renovar la sesión y de restablecer la contraseña, que se guardan con un código en lugar de tu email o tu dirección IP.',
        'el nombre o el email de quien la realizó',
        'hasta que cierras la pestaña, la posición de desplazamiento',
        'termina tras 8 horas',
        'Agencia Española de Protección de Datos',
        'Última actualización: 25 de diciembre de 2026.',
      ],
    ],
    [
      'ca',
      [
        'fins a 12 mesos després',
        "Desactivar el compte no n'esborra les dades automàticament.",
        'almenys cinc anys',
        'Esborranys de revisió, amb les seves fotos: fins que els completis',
        "Comptadors d'intents: deixen de comptar quan acaba el límit i s'esborren amb els intents posteriors.",
        "registres de funcionament. També comptadors que limiten els intents d'accés, de renovar la sessió i de restablir la contrasenya, que es desen amb un codi en lloc del teu correu electrònic o la teva adreça IP.",
        "el nom o el correu electrònic de qui l'ha feta",
        'fins que tanques la pestanya, la posició de desplaçament',
        "s'acaba després de 8 hores",
        'Agència Espanyola de Protecció de Dades',
        'Darrera actualització: 25 de desembre',
      ],
    ],
  ])('follows a language switch to %s, required statements included', async (lng, details) => {
    renderPage(NOTICE);
    await act(() => i18n.changeLanguage(lng));

    for (const detail of details) expect(text()).toContain(detail);
  });

  it('says that no notice is published when it is off', () => {
    renderPage({ enabled: false });

    expect(screen.getByTestId('privacy-none')).toHaveTextContent(
      'This installation has not published a privacy notice.',
    );
    expect(screen.queryByTestId('privacy-error')).toBeNull();
  });

  it('shows an error, not a missing notice, when it cannot be read', () => {
    renderPage('failed');

    expect(screen.getByTestId('privacy-error')).toBeInTheDocument();
    expect(screen.queryByTestId('privacy-none')).toBeNull();
  });

  it('says neither while the answer is pending', () => {
    renderPage('loading');

    expect(screen.getByTestId('privacy-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('privacy-none')).toBeNull();
    expect(screen.queryByTestId('privacy-error')).toBeNull();
  });
});
