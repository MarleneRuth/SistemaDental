import { expect, test } from '@playwright/test';

/**
 * CSP con nonce (F7). En E2E la web corre con `next dev`, así que la política incluye
 * 'unsafe-eval' y ws: (recarga en caliente); el resto de la política es la de producción.
 */
test.describe('Content-Security-Policy', () => {
  test('cada respuesta lleva la CSP con un nonce distinto', async ({ request }) => {
    const nonceOf = async () => {
      const res = await request.get('/');
      const csp = res.headers()['content-security-policy'] ?? '';
      expect(csp).toContain("'strict-dynamic'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
      return /'nonce-([^']+)'/.exec(csp)?.[1];
    };
    const a = await nonceOf();
    const b = await nonceOf();
    expect(a).toBeTruthy();
    expect(a).not.toBe(b);
  });

  test('la página se hidrata sin violaciones y un script inyectado no corre', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content Security Policy|Content-Security-Policy/i.test(m.text())) {
        violations.push(m.text());
      }
    });
    await page.goto('/reservar');
    // Hidratada: el asistente responde a la interacción (es un componente de cliente).
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(violations).toEqual([]);

    // HTML inyectado con un manejador en línea (como un nombre de paciente malicioso): con
    // 'strict-dynamic' y sin 'unsafe-inline', el navegador no lo ejecuta.
    await page.evaluate(() => {
      (window as unknown as { __xss?: boolean }).__xss = false;
      const div = document.createElement('div');
      div.innerHTML = '<img src="x-no-existe" onerror="window.__xss = true">';
      document.body.appendChild(div);
    });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { __xss?: boolean }).__xss)).toBe(false);
  });
});
