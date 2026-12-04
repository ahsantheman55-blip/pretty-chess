import { expect, test } from '@playwright/test';

test.use({
  permissions: ['clipboard-read', 'clipboard-write'],
});

test('Copy whole brief copies the page text to the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');

  const button = page.getByRole('button', { name: 'Copy whole brief' });
  await expect(button).toBeVisible();
  await expect(button).toHaveText('Copy whole brief');
  await expect(button).toHaveAccessibleName('Copy whole brief');
  await expect(button).not.toHaveAttribute('aria-label');

  const status = page.locator('#copy-brief-status');
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(status).toHaveAttribute('role', 'status');

  await expect(page.locator('#game option')).toHaveCount(15);
  await button.click();
  await expect(status).toHaveText('Brief copied');
  await expect(button).toBeFocused();

  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Master Game Reader');
  expect(text).toContain('Choose a game, then tap Play');
  expect(text).toContain('Playback');
  expect(text).toContain('The Opera Game, 1858');
  expect(text).toMatch(/Voice:/);
  expect(text).toMatch(/Weave from ply\s*8/);
  expect(text).toMatch(/Minimum master plies\s*6/);
  expect(text).not.toContain('Copy whole brief');
  expect(text).not.toContain('Brief copied');
  expect(text).not.toMatch(/a1\s*a2\s*a3\s*a4/);
});
