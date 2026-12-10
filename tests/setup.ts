import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

/* jsdom 没有实现 scrollTo，页面切成功页时会调用，这里补一个空实现。 */
if (!window.scrollTo) {
  Object.defineProperty(window, "scrollTo", { value: () => undefined, writable: true });
}

/* TDesign 用 matchMedia 判断响应式断点，jsdom 默认没有。 */
if (!window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false
    })
  });
}/* jsdom 没有 canvas 实现：图形验证码组件在 jsdom 里拿不到 2D 上下文，这里给出空实现避免噪音。 */
if (typeof HTMLCanvasElement !== "undefined" && !HTMLCanvasElement.prototype.getContext) {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    writable: true,
    value: () => null
  });
}

/* TDesign 1.19 的 Select / InputNumber 把 data-testid 透传到内层 input（带 -input 后缀），
   具体封装见 tests/helpers/dom.tsx。 */
