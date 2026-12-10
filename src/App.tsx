import { useMemo } from "react";
import { JoinPage } from "./JoinPage";
import { createMockApi } from "./lib/api";
import { DUPLICATE_MOBILE } from "./lib/api";

export function App() {
  // 演示环境用 mock：把 13900001111 当作「后端已存在申请」的手机号，便于现场验证 duplicate 分支。
  const api = useMemo(() => createMockApi({ duplicateMobiles: [DUPLICATE_MOBILE] }), []);
  return <JoinPage api={api} />;
}