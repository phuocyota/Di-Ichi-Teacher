import { expect, it } from "vitest";
import { clampLayout, moveLayout } from "./activityLayout.js";

it("clamps moves and resizing to the actual saved page bounds", () => {
  expect(clampLayout({ x: 999, y: 699, width: 300, height: 200 })).toEqual({
    x: 700,
    y: 500,
    width: 300,
    height: 200,
  });
  expect(
    moveLayout({ x: 700, y: 500, width: 300, height: 200 }, 200, 100),
  ).toEqual({ x: 700, y: 500, width: 300, height: 200 });
  expect(
    moveLayout({ x: 20, y: 20, width: 200, height: 200 }, -999, -999, true),
  ).toEqual({ x: 20, y: 20, width: 160, height: 100 });
});
