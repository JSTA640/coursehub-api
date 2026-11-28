import { isSwaggerEnabled } from './swagger.config.js';

describe('isSwaggerEnabled', () => {
  it.each(['development', 'test', undefined])('publishes /docs when NODE_ENV=%s', (env) => {
    expect(isSwaggerEnabled(env)).toBe(true);
  });

  it('never publishes /docs in production', () => {
    expect(isSwaggerEnabled('production')).toBe(false);
  });
});
