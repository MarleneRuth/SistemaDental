import { describe, expect, it } from 'vitest';
import { clinicImagePath, isValidSocialUrl } from './clinic-settings';

describe('isValidSocialUrl', () => {
  it('acepta enlaces https del dominio de cada red, con o sin subdominio', () => {
    expect(isValidSocialUrl('facebook', 'https://www.facebook.com/renovandosonrisas')).toBe(true);
    expect(isValidSocialUrl('facebook', 'https://m.facebook.com/x')).toBe(true);
    expect(isValidSocialUrl('facebook', 'https://fb.com/x')).toBe(true);
    expect(isValidSocialUrl('instagram', 'https://instagram.com/x')).toBe(true);
    expect(isValidSocialUrl('tiktok', 'https://www.tiktok.com/@x')).toBe(true);
  });

  it('rechaza otro dominio, http, credenciales, puerto o texto que no es enlace', () => {
    expect(isValidSocialUrl('facebook', 'https://instagram.com/x')).toBe(false);
    expect(isValidSocialUrl('instagram', 'https://evilinstagram.com/x')).toBe(false);
    expect(isValidSocialUrl('instagram', 'https://instagram.com.evil.test/x')).toBe(false);
    expect(isValidSocialUrl('tiktok', 'http://tiktok.com/@x')).toBe(false);
    expect(isValidSocialUrl('tiktok', 'https://user:pw@tiktok.com/@x')).toBe(false);
    expect(isValidSocialUrl('tiktok', 'https://tiktok.com:8443/@x')).toBe(false);
    expect(isValidSocialUrl('facebook', 'javascript:alert(1)')).toBe(false);
    expect(isValidSocialUrl('facebook', 'facebook.com/x')).toBe(false);
    expect(isValidSocialUrl('facebook', `https://facebook.com/${'x'.repeat(200)}`)).toBe(false);
  });
});

describe('clinicImagePath', () => {
  it('arma la ruta pública con la versión', () => {
    expect(clinicImagePath('hero', 'abc123')).toBe('/api/v1/clinic/images/hero?v=abc123');
  });
});
