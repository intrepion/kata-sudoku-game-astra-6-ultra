import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { INITIAL_PUZZLE } from '../../src/lib/sudoku';

async function printedFixture(page: Page, board: number[] = INITIAL_PUZZLE) {
  const url = await page.evaluate((numbers) => {
    const image = document.createElement('canvas');
    image.width = 900;
    image.height = 960;
    const context = image.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, image.width, image.height);
    context.fillStyle = '#315b48';
    context.font = '28px Georgia';
    context.fillText('A quiet Sunday puzzle', 90, 65);
    const x = 90;
    const y = 120;
    const cell = 80;
    context.strokeStyle = '#222222';
    for (let index = 0; index <= 9; index++) {
      context.lineWidth = index % 3 === 0 ? 4 : 1;
      context.beginPath();
      context.moveTo(x + index * cell, y);
      context.lineTo(x + index * cell, y + cell * 9);
      context.stroke();
      context.beginPath();
      context.moveTo(x, y + index * cell);
      context.lineTo(x + cell * 9, y + index * cell);
      context.stroke();
    }
    context.font = '44px Arial';
    context.fillStyle = '#222222';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    numbers.forEach((number, index) => {
      if (number) context.fillText(String(number), x + (index % 9 + 0.5) * cell,
        y + (Math.floor(index / 9) + 0.5) * cell + 2);
    });
    return image.toDataURL();
  }, board);
  return { name: 'sunday-puzzle.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') };
}

test.beforeEach(async ({ page }) => { await page.goto('/'); });

test('reads actual image pixels, reviews exact clues, and starts the imported game', async ({ page }) => {
  test.setTimeout(120_000);
  // This intentionally uses the real browser OCR worker and its downloaded model.
  const fixture = await printedFixture(page);
  await page.getByLabel('Upload a puzzle image').setInputFiles(fixture);
  await expect(page.getByRole('heading', { name: 'Just the nine-by-nine.' })).toBeVisible();
  await page.getByRole('button', { name: 'Read puzzle', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A quick double-check.' })).toBeVisible({ timeout: 100_000 });
  const actual = await page.locator('.import-review-board input').evaluateAll((inputs) =>
    inputs.map((input) => Number((input as HTMLInputElement).value)));
  expect(actual).toEqual(INITIAL_PUZZLE);
  await expect(page.getByRole('dialog')).toContainText('replaces your current game');
  await expect(page.getByText('Your imported puzzle', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Use this puzzle', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Your imported puzzle', { exact: true })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sudoku-studio-game-v1')!));
  expect(saved.puzzle).toEqual(INITIAL_PUZZLE);
  expect(saved.board).toEqual(INITIAL_PUZZLE);
  expect(saved.elapsed).toBeLessThan(3);
});

test('accepts a dropped image and reports a blank scan without inventing clues', async ({ page }) => {
  const fixture = await printedFixture(page, Array(81).fill(0));
  const transfer = await page.evaluateHandle(({ data, name, mimeType }) => {
    const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], name, { type: mimeType }));
    return transfer;
  }, { data: fixture.buffer.toString('base64'), name: fixture.name, mimeType: fixture.mimeType });
  await page.getByRole('button', { name: 'Drop a puzzle image or click to browse' }).dispatchEvent('drop', { dataTransfer: transfer });
  await page.getByRole('button', { name: 'Read puzzle', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('No numbers were recognized');
  await expect(page.locator('.import-review-board input')).toHaveCount(81);
  expect(await page.locator('.import-review-board input').evaluateAll((inputs) =>
    inputs.every((input) => !(input as HTMLInputElement).value))).toBe(true);
  await page.getByRole('button', { name: 'Use this puzzle', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('at least 17 more numbers');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('rejects unsupported files, allows manual correction, and blocks conflicting clues', async ({ page }) => {
  await page.getByLabel('Upload a puzzle image').setInputFiles({
    name: 'unsupported.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  });
  await expect(page.getByRole('alert')).toContainText('including HEIC and SVG');
  await page.getByRole('button', { name: /Enter numbers manually/ }).click();
  const inputs = page.locator('.import-review-board input');
  for (let index = 0; index < INITIAL_PUZZLE.length; index++) {
    if (INITIAL_PUZZLE[index]) await inputs.nth(index).fill(String(INITIAL_PUZZLE[index]));
  }
  await inputs.nth(0).fill('2');
  await page.getByRole('button', { name: 'Use this puzzle', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('repeat in a row, column or box');
  await expect(inputs.nth(0)).toHaveAttribute('aria-invalid', 'true');
  await inputs.nth(0).press('Delete');
  await expect(inputs.nth(0)).toHaveValue('');
  await page.getByRole('button', { name: 'Use this puzzle', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Your imported puzzle', { exact: true })).toBeVisible();
});

test('camera denial offers photo upload and dismissal preserves the current puzzle', async ({ page }) => {
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied for test', 'NotAllowedError'); };
  });
  await page.getByRole('button', { name: 'Scan with your camera' }).click();
  await expect(page.getByRole('alert')).toContainText('Camera access was not allowed');
  await expect(page.getByRole('button', { name: 'Choose or take a photo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Capture puzzle' })).toBeDisabled();
  await page.getByRole('button', { name: 'Close import' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-cell="3"]')).toHaveText('2');
});

test('closing the camera releases its media tracks', async ({ page }) => {
  await page.evaluate(() => {
    const camera = document.createElement('canvas');
    camera.width = 640;
    camera.height = 480;
    const context = camera.getContext('2d')!;
    context.fillStyle = '#eeeeee';
    context.fillRect(0, 0, 640, 480);
    const stream = camera.captureStream(10);
    (window as unknown as { testCameraStream: MediaStream }).testCameraStream = stream;
    navigator.mediaDevices.getUserMedia = async () => stream;
    // New frames ensure the video reaches a playable state in headless Chromium.
    const ticker = setInterval(() => context.fillRect(0, 0, 640, 480), 100);
    stream.getVideoTracks()[0].addEventListener('ended', () => clearInterval(ticker));
  });
  await page.getByRole('button', { name: 'Scan with your camera' }).click();
  await expect(page.getByRole('button', { name: 'Capture puzzle' })).toBeEnabled();
  await page.getByRole('button', { name: 'Close import' }).click();
  expect(await page.evaluate(() => (window as unknown as { testCameraStream: MediaStream })
    .testCameraStream.getTracks().every((track) => track.readyState === 'ended'))).toBe(true);
});

test('cancels a pending scan and reports a reader-loading failure on retry', async ({ page }) => {
  let waiting: () => void;
  const loading = new Promise<void>(resolve => { waiting = resolve; });
  let release: () => void;
  const proceed = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/tesseract(?:\.js|[_-]).*\.js|\/worker\.min\.js/, async route => {
    waiting();
    await proceed;
    await route.abort('failed');
  });
  try {
    await page.getByLabel('Upload a puzzle image').setInputFiles(await printedFixture(page));
    await page.getByRole('button', { name: 'Read puzzle', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Cancel scan' })).toBeVisible();
    await loading;
    await page.getByRole('button', { name: 'Cancel scan' }).click();
    await expect(page.getByRole('heading', { name: 'Just the nine-by-nine.' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    release();
    await page.getByRole('button', { name: 'Read puzzle', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('number reader could not finish');
    await expect(page.getByRole('heading', { name: 'Just the nine-by-nine.' })).toBeVisible();
  } finally { release!(); }
});

test('oversize uploads leave the original game intact and the modal can dismiss via backdrop', async ({ page }) => {
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Drop a puzzle image or click to browse' }).press('Enter');
  await picker;
  await page.getByLabel('Upload a puzzle image').evaluate(input => {
    const file = new File(['sample'], 'large.png', {type:'image/png'});
    Object.defineProperty(file, 'size', {value: 21 * 1024 * 1024});
    const transfer = new DataTransfer();
    transfer.items.add(file);
    Object.defineProperty(input, 'files', {configurable:true,value:transfer.files});
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await expect(page.getByRole('alert')).toContainText('larger than 20 MB');
  await page.locator('.import-backdrop').dispatchEvent('mousedown');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-cell="3"]')).toHaveText('2');
});

test('manual review distinguishes one missing clue from an impossible board', async ({ page }) => {
  await page.getByLabel('Upload a puzzle image').setInputFiles({
    name:'invalid.svg', mimeType:'image/svg+xml', buffer:Buffer.from('<svg/>'),
  });
  await page.getByRole('button', { name: /Enter numbers manually/ }).click();
  const cells = page.locator('.import-review-board input');
  let filled = 0;
  for (const [i, value] of INITIAL_PUZZLE.entries()) {
    if (value && filled++ < 16) await cells.nth(i).fill(String(value));
  }
  await page.getByRole('button', { name: 'Use this puzzle', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('at least 1 more number.');
  for (const [i, value] of INITIAL_PUZZLE.entries()) {
    if (value) await cells.nth(i).fill(String(value));
  }
  await cells.nth(0).press('q');
  await expect(cells.nth(0)).toHaveValue('');
  await cells.nth(0).fill('3');
  await page.getByRole('button', { name: 'Use this puzzle', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('no solution');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a scan that exceeds its deadline offers manual entry', async ({ page }) => {
  await page.clock.install();
  let unblock: () => void;
  const stalled = new Promise<void>(resolve => { unblock = resolve; });
  await page.route(/\/tesseract(?:\.js|[_-]).*\.js/, async route => {
    await stalled;
    await route.abort();
  });
  try {
    await page.getByLabel('Upload a puzzle image').setInputFiles(await printedFixture(page));
    await page.getByRole('button', { name: 'Read puzzle', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Cancel scan' })).toBeVisible();
    await page.clock.fastForward(121_000);
    await expect(page.getByRole('alert')).toContainText('reader took too long');
    await page.getByRole('button', { name: /Enter manually/ }).click();
    await expect(page.locator('.import-review-board input')).toHaveCount(81);
  } finally { unblock!(); }
});

test('camera tabs and file dialogs keep the image source under user control', async ({ page }) => {
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new Error('Camera temporarily busy'); };
  });
  const upload = page.waitForEvent('filechooser');
  await page.getByRole('button', {name:'Upload a puzzle',exact:true}).click();
  await upload;
  await page.getByRole('button', {name:'Scan with your camera'}).click();
  await expect(page.getByRole('alert')).toContainText('Camera temporarily busy');
  const cameraPicker = page.waitForEvent('filechooser');
  await page.getByRole('button', {name:'Choose or take a photo'}).click();
  await cameraPicker;
  await page.getByRole('button', {name:'Upload a photo',exact:true}).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button',{name:'Use your camera',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Camera temporarily busy');
  await page.getByRole('button',{name:'Upload a photo',exact:true}).click();
  const photoPicker = page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'Choose a photo',exact:true}).click();
  await (await photoPicker).setFiles(await printedFixture(page, Array(81).fill(0)));
  await expect(page.getByRole('heading', { name: 'Just the nine-by-nine.' })).toBeVisible();
  const crop=page.locator('.import-crop-box');
  const original=await crop.getAttribute('style');
  await crop.dispatchEvent('pointercancel');
  await crop.dispatchEvent('pointermove',{clientX:400,clientY:400});
  expect(await crop.getAttribute('style')).toBe(original);
});

test('an OCR attempt without a canvas context fails explicitly', async ({ page }) => {
  const error = await page.evaluate(async () => {
    const path = '/src/lib/ocr.ts';
    const { suggestGridCrop } = await import(path);
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => null;
    try { suggestGridCrop(new Image()); }
    catch (reason) { return (reason as Error).message; }
    finally { HTMLCanvasElement.prototype.getContext = original; }
  });
  expect(error).toContain('could not open this image');
});

test('closing the camera while permission is pending stops a later stream', async ({page}) => {
  await page.evaluate(() => {
    let resolveCamera: (stream: MediaStream) => void;
    navigator.mediaDevices.getUserMedia = () => new Promise(resolve => { resolveCamera = resolve; });
    Object.assign(window, {
      finishPendingCamera() {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const track = canvas.captureStream().getVideoTracks()[0];
        const stream = new MediaStream([track]);
        resolveCamera(stream);
        return track;
      },
    });
  });
  await page.getByRole('button',{name:'Scan with your camera'}).click();
  await expect(page.getByText('Starting your camera…')).toBeVisible();
  await page.getByRole('button',{name:'Close import'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const result=await page.evaluate(async () => {
    const {finishPendingCamera}=window as unknown as {finishPendingCamera:()=>MediaStreamTrack};
    const track=finishPendingCamera();
    await Promise.resolve();
    return track.readyState;
  });
  expect(result).toBe('ended');
});

test('OCR retry keeps recognized digits and marks the cells that still need review',async ({page}) => {
  // The neighboring test still runs the real Tesseract worker against actual pixels.
  await page.route(/\/tesseract(?:\.js|[_-]).*\.js/, route => route.fulfill({
    contentType:'text/javascript',
    body:`
      export const PSM={SINGLE_CHAR:10,SINGLE_WORD:8};
      export async function createWorker(language, mode, options) {
        let reads=0, segmentation;
        options.logger({ status:'loading language traineddata', progress:0.5 });
        return {
          async setParameters(p) { segmentation=p.tessedit_pageseg_mode; },
          async recognize() {
            reads++;
            if (reads===1 || reads===3 || reads===4) return {data:{text:'?',confidence:20}};
            if (reads===2 && segmentation===PSM.SINGLE_WORD) return {data:{text:'2',confidence:55}};
            return {data:{text:'8',confidence:95}};
          },
          async terminate() {},
        };
      }
      export default { PSM, createWorker };`,
  }));
  await page.getByLabel('Upload a puzzle image').setInputFiles(await printedFixture(page));
  await page.getByRole('button',{name:'Read puzzle',exact:true}).click();
  await expect(page.getByRole('heading',{name:'A quick double-check.'})).toBeVisible();
  await expect(page.getByText('Amber cells need a closer look.')).toBeVisible();
  const flagged=page.locator('.import-review-board input.uncertain');
  await expect(flagged).toHaveCount(2);
  await expect(flagged.nth(0)).toHaveValue('2');
  await expect(flagged.nth(1)).toHaveValue('');
  await expect(flagged.nth(0)).toHaveAccessibleName(/please check this number/);
  await page.getByRole('button',{name:'Adjust photo'}).click();
  await expect(page.getByRole('heading',{name:'Just the nine-by-nine.'})).toBeVisible();
});
