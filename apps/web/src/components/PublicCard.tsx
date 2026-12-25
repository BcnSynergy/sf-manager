import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSelector } from './LanguageSelector';

type PublicCardProps = {
  title: string;
  children: ReactNode;
  // Lets the page move focus to its heading (use-action-focus.ts).
  headingRef?: Ref<HTMLHeadingElement>;
  // For a page of text instead of a short form.
  wide?: boolean;
};

// The login page's frame (logo, title, card, credit, language selector) for
// the other public pages: the password reset pages and the privacy notice sit
// outside the app shell and look like the login page. LoginPage keeps its own
// copy of this markup on purpose: changes to these pages do not touch its
// behavior.
export function PublicCard({ title, children, headingRef, wide }: PublicCardProps) {
  const { t } = useTranslation();
  return (
    <main className="sf-login">
      <div className={wide ? 'sf-login-card sf-login-card-wide' : 'sf-login-card'}>
        <picture className="sf-login-logo">
          <source srcSet="/logo-on-dark.svg" media="(prefers-color-scheme: dark)" />
          <img src="/logo.svg" alt={t('auth.logoAlt')} data-testid="login-logo" />
        </picture>
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
          {title}
        </h1>
        {children}
        <div className="sf-login-foot">
          <span className="sf-credit" data-testid="login-credit">
            <picture>
              <source srcSet="/bcnsynergy-mark-on-dark.svg" media="(prefers-color-scheme: dark)" />
              <img src="/bcnsynergy-mark.svg" alt="" />
            </picture>
            {t('brand.credit')}
          </span>
          <LanguageSelector />
        </div>
      </div>
    </main>
  );
}
