import { expect, test } from "@playwright/test";
import { INITIAL_PUZZLE, solve } from "../../src/lib/sudoku";

test("the browser rules reject malformed, contradictory, impossible and ambiguous boards", async ({
  page,
}) => {
  await page.goto("/");
  const cases = await page.evaluate(async () => {
    const path = "/src/lib/sudoku.ts";
    const {
      INITIAL_PUZZLE,
      countSolutions,
      getCandidates,
      getConflicts,
      isComplete,
      solve,
      validatePuzzle,
    } = await import(path);
    const board = [...INITIAL_PUZZLE];
    const answer = solve(board)!;
    const impossible = [...board];
    impossible[0] = 3;
    const ambiguous = answer.map((n: number) => (n === 1 || n === 2 ? 0 : n));
    const conflicting = [...board];
    conflicting[0] = 2;
    return {
      intact: JSON.stringify(board) === JSON.stringify(INITIAL_PUZZLE),
      short: solve([1]),
      sparse: solve(new Array(81)),
      negative: solve(Array(81).fill(-1)),
      occupied: getCandidates(board, 3),
      outside: getCandidates(board, 82),
      available: getCandidates(board, 0),
      invalidComplete: isComplete(Array(81).fill(1)),
      truncatedComplete: isComplete(answer.slice(1)),
      complete: isComplete(answer),
      count: countSolutions(Array(81).fill(0), 3),
      contradictory: countSolutions(conflicting),
      invalidImport: validatePuzzle([1, 2]).valid,
      conflictImport: validatePuzzle(conflicting).message,
      tooFew: validatePuzzle(Array(81).fill(0)).message,
      invalidDigits: [...getConflicts([-1, 0, 13])].sort(),
      negativeIndex: getCandidates(board, -1),
      fractionalIndex: getCandidates(board, 0.5),
      impossible: validatePuzzle(impossible).message,
      ambiguous: validatePuzzle(ambiguous).message,
    };
  });
  expect(cases).toMatchObject({
    intact: true,
    short: null,
    sparse: null,
    negative: null,
    occupied: [],
    outside: [],
    available: [3, 4, 5],
    invalidComplete: false,
    truncatedComplete: false,
    complete: true,
    count: 3,
    contradictory: 0,
    invalidImport: false,
    invalidDigits: [0, 2],
    negativeIndex: [],
    fractionalIndex: [],
  });
  expect(cases.impossible).toContain("no solution");
  expect(cases.ambiguous).toContain("more than one solution");
  expect(cases.conflictImport).toContain("repeat");
  expect(cases.tooFew).toContain("17");
});

test("preferences recover from invalid storage and victory can start a different difficulty", async ({
  page,
}) => {
  const answer = solve(INITIAL_PUZZLE)!;
  await page.addInitScript(
    ({ puzzle, almost }) => {
      localStorage.setItem("sudoku-preferences", "{broken");
      localStorage.setItem(
        "sudoku-studio-game-v1",
        JSON.stringify({
          puzzle,
          board: almost,
          notes: Array.from({ length: 81 }, () => []),
          difficulty: "medium",
          elapsed: 52,
          mistakes: 0,
          hints: 0,
          source: "generated",
        }),
      );
    },
    { puzzle: INITIAL_PUZZLE, almost: answer.map((n, i) => (i === 0 ? 0 : n)) },
  );
  await page.goto("/");
  await page.getByRole("button", { name: /New to Sudoku/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.locator(".modal-backdrop").dispatchEvent("mousedown");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Game settings" }).click();
  await page.getByRole("checkbox", { name: /Evening mode/ }).check();
  await page.getByRole("checkbox", { name: /A little focus/ }).uncheck();
  await page.getByRole("button", { name: /All set/ }).click();
  await page.locator('[data-cell="0"]').click();
  await page.keyboard.press(String(answer[0]));
  await expect(page.getByRole("dialog")).toContainText(
    "One lovely little victory",
    { ignoreCase: true },
  );
  await page.getByRole("button", { name: /One more little challenge/ }).click();
  await page.getByRole("button", { name: /A deeper focus/ }).click();
  await page
    .getByRole("button", { name: "Start a new puzzle", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Puzzle difficulty" }),
  ).toHaveValue("hard");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("closing a restored victory cannot alter its finished board", async ({
  page,
}) => {
  const answer = solve(INITIAL_PUZZLE)!;
  await page.addInitScript(
    ({ puzzle, board }) => {
      localStorage.setItem(
        "sudoku-studio-game-v1",
        JSON.stringify({
          puzzle,
          board,
          notes: Array.from({ length: 81 }, () => []),
          difficulty: "medium",
          elapsed: 52,
          mistakes: 0,
          hints: 0,
          source: "Classic puzzle",
        }),
      );
    },
    { puzzle: INITIAL_PUZZLE, board: answer },
  );
  await page.goto("/");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator('[data-cell="0"]').click();
  await page.keyboard.press("1");
  await expect(page.locator('[data-cell="0"]')).toHaveText(String(answer[0]));
});
