import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signCloudinaryParams } from './cloudinary';
import { fromFields, toFields } from './firebase/values';

describe('Firestore values', () => {
  it('ida e volta preserva os dados', () => {
    const data = {
      name: 'Corte',
      priceCents: 4500,
      ratio: 0.5,
      active: true,
      tags: ['a', 'b'],
      rules: { slotStepMin: 15 },
      empty: null,
    };
    expect(fromFields(toFields(data))).toEqual(data);
  });

  it('inteiros viram integerValue (string) e undefined é omitido', () => {
    const f = toFields({ n: 10, skip: undefined });
    expect(f).toEqual({ n: { integerValue: '10' } });
  });
});

describe('signCloudinaryParams', () => {
  it('assina params ordenados + secret em SHA-1 hex', async () => {
    const params = { timestamp: 1700000000, folder: 'barber-saas/tenants/t1/logo' };
    const expected = createHash('sha1')
      .update('folder=barber-saas/tenants/t1/logo&timestamp=1700000000' + 'segredo')
      .digest('hex');
    expect(await signCloudinaryParams(params, 'segredo')).toBe(expected);
  });
});
