import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const key = "sudoku-studio-game-v1";
const cell = (page: Page, index: number) =>
  page.locator(`[data-cell="${index}"]`);

test("storage refusal preserves current-session play and the last durable board", async ({
  page,
}) => {
  await page.goto("/");
  const before = await page.evaluate((key) => localStorage.getItem(key), key);
  expect(before).not.toBeNull();
  await page.evaluate((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key || name === "sudoku-preferences")
        throw new DOMException("Storage full", "QuotaExceededError");
      write.call(this, name, value);
    };
  }, key);
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await cell(page, 0).click();
  await page.keyboard.press("4");
  await expect(cell(page, 0)).toHaveText("4");
  await expect(page.getByText("Progress saved for this session")).toBeVisible();
  expect(
    JSON.parse((await page.evaluate((key) => localStorage.getItem(key), key))!)
      .board,
  ).toEqual(JSON.parse(before!).board);
  await page.keyboard.press("u");
  await expect(cell(page, 0)).toBeEmpty();
});

test("a pasted blank photo reaches manual review without downloading a reader", async ({
  page,
}) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/i, (route) => route.abort());
  await page.goto("/");
  const retained = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 300;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, 300, 300);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((value) => resolve(value!), "image/png"),
    );
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "blank.png", { type: "image/png" }));
    return document.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: transfer,
        cancelable: true,
      }),
    );
  });
  expect(retained).toBe(false);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Just the nine-by-nine.")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Read puzzle", exact: true })
    .click();
  await expect(dialog.getByText(/No numbers were recognized/)).toBeVisible();
  await expect(
    dialog.getByRole("textbox", { name: /^Row 1, column 1/ }),
  ).toHaveValue("");
});

test("drop marks the upload target, rejects unsupported content, and accepts a later photo", async ({
  page,
}) => {
  await page.goto("/");
  const drop = page.getByRole("button", { name: /Drop a puzzle image/ });
  await drop.dispatchEvent("dragover");
  await expect(drop).toHaveClass(/dragging/);
  await drop.dispatchEvent("dragleave");
  await expect(drop).not.toHaveClass(/dragging/);
  await drop.evaluate((element) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File(["not a photo"], "grid.txt", { type: "text/plain" }),
    );
    element.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }),
    );
  });
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Other formats/)).toBeVisible();
  const target = dialog.locator(".import-dropzone");
  await target.dispatchEvent("dragover");
  await expect(target).toHaveClass(/is-dragging/);
  await target.dispatchEvent("dragleave");
  await expect(target).not.toHaveClass(/is-dragging/);
  await target.evaluate(async (element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 300;
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((value) => resolve(value!), "image/png"),
    );
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File([blob], "replacement.png", { type: "image/png" }),
    );
    element.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }),
    );
  });
  await expect(dialog.getByText("Just the nine-by-nine.")).toBeVisible();
  await expect(dialog.getByText(/Other formats/)).toBeHidden();
});

test("an undersized synthetic camera photo returns to upload and releases the stream", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const camera = document.createElement("canvas");
    camera.width = 120;
    camera.height = 120;
    const context = camera.getContext("2d")!;
    context.fillStyle = "#eeeeee";
    context.fillRect(0, 0, 120, 120);
    const stream = camera.captureStream(10);
    const track = stream.getVideoTracks()[0];
    const ticker = setInterval(() => {
      if (track.readyState === "ended") clearInterval(ticker);
      else context.fillRect(0, 0, 120, 120);
    }, 100);
    Object.assign(window, { testCaptureTrack: track });
    navigator.mediaDevices.getUserMedia = async () => stream;
  });
  await page.getByRole("button", { name: "Scan with your camera" }).click();
  const dialog = page.getByRole("dialog");
  const capture = dialog.getByRole("button", { name: "Capture puzzle" });
  await expect(capture).toBeEnabled();
  await capture.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "This image is too small",
  );
  await expect(
    dialog.getByRole("button", { name: "Choose a photo" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { testCaptureTrack: MediaStreamTrack })
            .testCaptureTrack.readyState,
      ),
    )
    .toBe("ended");
});

test("keyboard selection wraps, a no-selection hint is undoable, and multiple mistakes are announced", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("3");
  await expect(page.getByRole("status")).toContainText(
    "Choose an empty square first.",
  );
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);

  await page.getByRole("button", { name: "Hint", exact: true }).click();
  await expect(cell(page, 0)).toHaveText("4");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(cell(page, 0)).toBeEmpty();
  await cell(page, 0).click();
  await page.keyboard.press("ArrowUp");
  await expect(cell(page, 72)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(cell(page, 0)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(cell(page, 8)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, 0)).toBeFocused();

  await page.keyboard.press("1");
  await cell(page, 1).click();
  await page.keyboard.press("1");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(
    "2 squares need another look.",
  );
});
