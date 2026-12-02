import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Screenshot directory: FLAPS_E2E_SCREENSHOTS, or test-results/screenshots under the repo root.
const SHOTS = resolve(process.env.FLAPS_E2E_SCREENSHOTS || 'test-results/screenshots');

const shot = (page: Page, name: string) => {
  mkdirSync(SHOTS, { recursive: true });
  return page.screenshot({ path: join(SHOTS, `e2e-${name}.png`), fullPage: true });
};

const storyCard = (page: Page, title: string) => page.locator('[id^="story-"]').filter({ hasText: title });
const deckButton = (page: Page, value: string) =>
  page.getByRole('group', { name: 'Voting deck' }).getByRole('button', { name: value, exact: true });
const userRow = (page: Page, name: string) => page.getByRole('table', { name: 'Connected users' }).locator(`tr[aria-label^="${name},"]`);

test('facilitator and participant run a full estimation round', async ({ browser, baseURL }) => {
  const facCtx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const parCtx = await browser.newContext();
  const fac = await facCtx.newPage();
  const par = await parCtx.newPage();

  // Facilitator creates a room.
  await fac.goto('/');
  await fac.locator('#name').fill('Fran');
  await fac.locator('#createRoomBtn').click();
  await expect(fac).toHaveURL(/\/room\/[^/?]+\?mod=/);
  await expect(fac.locator('#modePill')).toHaveText('Facilitator');
  const roomId = new URL(fac.url()).pathname.split('/').pop()!;

  // Two stories.
  for (const [num, title] of [
    ['ABC-1', 'Login page'],
    ['ABC-2', 'Profile page'],
  ]) {
    await fac.locator('#jiraNumber').fill(num);
    await fac.locator('#storyTitle').fill(title);
    await fac.locator('#addToQueueBtn').click();
    await expect(storyCard(fac, title)).toBeVisible();
  }

  // Share the participant link.
  await fac.locator('#shareParticipantBtn').click();
  await expect(fac.getByText('✓ Link copied to clipboard!')).toBeVisible();
  const link = await fac.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(`${baseURL}/room/${roomId}`);
  await shot(fac, '01-facilitator-room');

  // Participant opens the link and joins.
  await par.goto(link);
  await expect(par.locator('#joinBtn')).toBeDisabled();
  await par.locator('#name').fill('Pat');
  await par.locator('#joinBtn').click();
  await expect(par.locator('#modePill')).toHaveText('Participant');
  await expect(userRow(fac, 'Pat')).toBeVisible();
  await expect(userRow(par, 'Fran')).toBeVisible();

  // Facilitator activates the first story; both vote.
  await storyCard(fac, 'Login page').getByRole('button', { name: 'Vote', exact: true }).click();
  await expect(deckButton(par, '5')).toBeEnabled();
  await deckButton(fac, '5').click();
  await deckButton(par, '8').click();
  await expect(deckButton(par, '8')).toHaveAttribute('aria-pressed', 'true');
  await expect(fac.locator('#revealBtn')).toBeEnabled();
  await shot(par, '02-participant-voted');

  // Reveal and finalize.
  await fac.locator('#revealBtn').click();
  await expect(fac.locator('#votePill')).toHaveText('Revealed');
  await expect(par.locator('#votePill')).toHaveText('Revealed');
  await fac.getByRole('radio', { name: '8', exact: true }).click();
  await expect(storyCard(fac, 'Login page')).toContainText('Final 8');
  await expect(storyCard(par, 'Login page')).toContainText('Final 8');
  await shot(fac, '03-finalized');

  // Re-vote the finalized story, vote again and finalize with a new value.
  await storyCard(fac, 'Login page').getByRole('button', { name: 'Re-Vote' }).click();
  await expect(fac.locator('#votePill')).toHaveText('Voting');
  await expect(storyCard(fac, 'Login page')).not.toContainText('Final 8');
  await expect(deckButton(par, '3')).toBeEnabled();
  await deckButton(fac, '3').click();
  await deckButton(par, '3').click();
  await expect(fac.locator('#revealBtn')).toBeEnabled();
  await fac.locator('#revealBtn').click();
  await expect(fac.locator('#votePill')).toHaveText('Revealed');
  await fac.getByRole('radio', { name: '3', exact: true }).click();
  await expect(storyCard(fac, 'Login page')).toContainText('Final 3');
  await expect(storyCard(par, 'Login page')).toContainText('Final 3');

  // Delete the second story (immediate, no confirmation).
  await storyCard(fac, 'Profile page').getByRole('button', { name: 'Delete story' }).click();
  await expect(storyCard(fac, 'Profile page')).toHaveCount(0);
  await expect(storyCard(par, 'Profile page')).toHaveCount(0);

  // Export Markdown (download) and PDF report (popup).
  const downloadPromise = fac.waitForEvent('download');
  await fac.getByRole('button', { name: 'Export .md' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.md$/);
  await expect(fac.getByText('✓ Markdown exported')).toBeVisible();

  const popupPromise = fac.waitForEvent('popup');
  await fac.getByRole('button', { name: 'Export .pdf' }).click();
  const popup = await popupPromise;
  await expect(popup.getByText('Story Point Estimates', { exact: true })).toBeVisible();
  await shot(popup, '04-report');
  await popup.close();
  await expect(fac.getByText('✓ Report opened in a new tab')).toBeVisible();

  // Participant reload resumes the session without a manual join.
  await par.reload();
  await expect(par.locator('#modePill')).toHaveText('Participant');
  await expect(par.locator('#joinBtn')).toBeDisabled();
  await expect(storyCard(par, 'Login page')).toContainText('Final 3');
  await expect(userRow(fac, 'Pat')).not.toHaveAttribute('aria-label', /Away/);
  await shot(par, '05-participant-resumed');

  await facCtx.close();
  await parCtx.close();
});
