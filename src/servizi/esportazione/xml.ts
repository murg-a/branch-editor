// Servizi · Esportazione — piccoli aiuti per scrivere XML (Word e ODT).

/** Testo dentro l'XML: i caratteri di controllo non sono permessi e si tolgono. */
export function xml(t: string): string {
  return t
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const TESTA_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const PAESI: Record<string, string> = { it: 'IT', en: 'US', fr: 'FR', de: 'DE', es: 'ES', pt: 'PT', nl: 'NL', ca: 'ES', ro: 'RO', pl: 'PL' };

/** «it» o «it-CH» in lingua e paese. */
export function linguaPaese(l: string): { lingua: string; paese: string } {
  const [a, b] = l.trim().split(/[-_]/);
  const lingua = /^[a-z]{2,3}$/i.test(a ?? '') ? a.toLowerCase() : 'it';
  return { lingua, paese: (b && /^[a-z]{2}$/i.test(b) ? b.toUpperCase() : PAESI[lingua]) ?? '' };
}
