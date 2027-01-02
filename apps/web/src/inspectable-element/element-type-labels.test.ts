import { describe, expect, it } from 'vitest';
import { elementTypeSchema, type ElementType } from '@sf-manager/validation';
import ca from '../i18n/locales/ca.json';
import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import { mapElementTypeToLabelKey } from './element-type-labels';

function labelOf(locale: typeof en, elementType: ElementType): string | undefined {
  const name = mapElementTypeToLabelKey(elementType).split('.').pop() as string;
  return (locale.inspectableElement.type as Record<string, string>)[name];
}

describe('element type labels', () => {
  it.each([
    [
      'en',
      en,
      [
        'Fire extinguisher',
        'Fire hose reel',
        'Fire alarm control panel',
        'Manual call point',
        'Siren',
        'Fire detector',
      ],
    ],
    [
      'es',
      es,
      [
        'Extintor',
        'BIE',
        'Central de detección',
        'Pulsador de alarma',
        'Sirena',
        'Detector de incendios',
      ],
    ],
    [
      'ca',
      ca,
      [
        'Extintor',
        'BIE',
        'Central de detecció',
        "Polsador d'alarma",
        'Sirena',
        "Detector d'incendis",
      ],
    ],
  ])('names every element type in %s', (_name, locale, expected) => {
    expect(elementTypeSchema.options.map((type) => labelOf(locale as typeof en, type))).toEqual(
      expected,
    );
  });
});
